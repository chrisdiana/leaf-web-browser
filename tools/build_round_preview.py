"""Build a local Round 2 preview without enabling Round 2 in the store manifest."""
from pathlib import Path
import hashlib, json, shutil, subprocess, zipfile

ROOT = Path(__file__).resolve().parents[1]

def main():
    work = ROOT / 'build/round-preview-project'
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    for name in ['package.json', 'package-lock.json', 'wscript']:
        shutil.copy2(ROOT / name, work / name)
    for name in ['src', 'resources', 'phone', 'node_modules']:
        if (ROOT / name).exists():
            shutil.copytree(ROOT / name, work / name)
    package = json.loads((work / 'package.json').read_text())
    package['pebble']['targetPlatforms'] = ['emery', 'gabbro']
    (work / 'package.json').write_text(json.dumps(package, indent=2) + '\n')
    pebble = shutil.which('pebble') or str(Path.home() / '.local/bin/pebble')
    subprocess.run([pebble, 'build'], cwd=work, check=True)
    source = work / 'build' / (work.name + '.pbw')
    with zipfile.ZipFile(source) as bundle:
        info = json.loads(bundle.read('appinfo.json'))
        assert info['targetPlatforms'] == ['emery', 'gabbro']
    release = ROOT / 'releases' / ('leaf-web-browser-' + package['version'] + '-round-preview.pbw')
    release.parent.mkdir(exist_ok=True)
    shutil.copy2(source, release)
    with zipfile.ZipFile(release, 'a', zipfile.ZIP_DEFLATED) as bundle:
        bundle.write(ROOT / 'THIRD_PARTY_NOTICES.md', 'licenses/THIRD_PARTY_NOTICES.md')
        bundle.write(ROOT / 'resources/fonts/OFL.txt', 'licenses/IBMPlexMono-OFL.txt')
    report = {'version': package['version'], 'pbw': str(release.relative_to(ROOT)),
              'platforms': info['targetPlatforms'], 'published': False,
              'sha256': hashlib.sha256(release.read_bytes()).hexdigest()}
    (ROOT / 'build/round-preview.json').write_text(json.dumps(report, indent=2) + '\n')
    print('Local preview only: ' + str(release))

if __name__ == '__main__':
    main()
