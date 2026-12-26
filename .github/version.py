"""Plan the version before tests and apply the same manifest in the release job."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from packaging.version import Version

FORMAT = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+(?:(?:a|b|rc)[0-9]+)?")


def plan(value, tags, current):
    if not FORMAT.fullmatch(value) or str(Version(value)) != value:
        raise ValueError(f"Invalid manifest version: {value}")
    version = Version(value)
    latest = max((Version(t.removeprefix("v")) for t in tags
                  if FORMAT.fullmatch(t.removeprefix("v"))), default=None)
    if value in current or latest is None or version > latest:
        return value
    if version < latest:
        raise ValueError(f"Version regression: {version} < {latest}")
    if version.pre:
        stage, number = version.pre
        return f"{version.base_version}{stage}{number + 1}"
    return f"{version.major}.{version.minor}.{version.micro + 1}"


def git(*args):
    return subprocess.check_output(["git", *args], text=True).splitlines()


if __name__ == "__main__":
    path, = Path("custom_components").glob("*/manifest.json")
    raw = path.read_text()
    manifest = json.loads(raw)
    assert manifest["domain"] == path.parent.name
    old = manifest["version"]
    if len(sys.argv) == 2:
        version = sys.argv[1]
        assert FORMAT.fullmatch(version) and Version(version) >= Version(old)
    else:
        previous = git("log", "-1", "--format=%B", "--grep=^Source: " + git("rev-parse","HEAD")[0] + "$", "--all")
        if previous and previous[0].startswith("Release "):
            old_release = previous[0].split()[-1]
            if FORMAT.fullmatch(old_release) and old_release in git("tag"):
                current = [old_release]
                old_value = old_release
            else:
                current, old_value = [], old
        else:
            current, old_value = [], old
        version = plan(old_value, git("tag"), current or git("tag", "--points-at", "HEAD"))
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print(f"version={version}", file=out)
    if version != old:
        updated = re.sub(r'("version"\s*:\s*")[^"]+"', rf'\g<1>{version}"', raw)
        assert json.loads(updated) == {**manifest, "version": version}
        path.write_text(updated)
    print(f"{path}: {old} -> {version}")
