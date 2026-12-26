"""Publish the authorized release using the official CLI and dashboard API."""
from contextlib import ExitStack
from pathlib import Path
import hashlib, io, json, os, shutil, subprocess
import requests
from PIL import Image, ImageChops, ImageStat
from pebble_tool.account import get_account

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://appstore-api.repebble.com'

def main():
    os.chdir(ROOT)
    report = json.loads(Path('store/release.json').read_text())
    assert all('banner' in item.lower() for item in report['pending_preparation']), 'Finish release preparation first'
    release = Path(report['pbw'])
    assert hashlib.sha256(release.read_bytes()).hexdigest() == report['pbw_sha256']
    token = get_account(auth_provider='firebase').get_access_token()
    auth = {'Authorization': 'Bearer ' + token}
    def identity():
        response = requests.get(BASE + '/api/v1/developer/me', headers=auth, timeout=30)
        response.raise_for_status()
        data = response.json()
        assert data['developer']['name'] == 'Chris Diana', 'Unexpected developer account'
        return next((v for k, v in data.get('app_lookup', {}).get('by_app_uuid', {}).items()
                     if k.lower() == report['uuid'].lower()), None)
    session = requests.Session()
    response = session.post(BASE + '/api/auth/firebase/session', json={'idToken': token}, timeout=30)
    response.raise_for_status()
    def get_app(identifier):
        response = session.get(BASE + '/api/dashboard/apps/' + identifier, timeout=30)
        response.raise_for_status()
        return response.json()['app']
    identifier = identity()
    existing = get_app(identifier) if identifier else None
    already = existing and existing.get('latest_release', {}).get('version') == report['version'] and existing['latest_release'].get('is_published')
    if not already:
        command = [shutil.which('pebble') or str(Path.home() / '.local/bin/pebble'), 'publish', '--pbw', str(release),
                   '--non-interactive', '--is-published', '--name', 'Leaf Web Browser',
                   '--description', Path('store/description.txt').read_text(),
                   '--release-notes', Path('store/release-notes.txt').read_text(),
                   '--category', 'tools', '--source', 'https://github.com/chrisdiana/leaf-web-browser',
                   '--icon-small', 'resources/store/icon_80x80.png',
                   '--icon-large', 'resources/store/icon_144x144.png',
                   '--no-gif-all-platforms', '--screenshots', *report['selected_screenshots']]
        with Path('artifacts/store-publish-' + report['version'] + '.txt').open('w') as log:
            result = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, timeout=360)
        assert result.returncode == 0, 'Publication failed; inspect the local publication log'
    identifier = identity()
    assert identifier
    app = get_app(identifier)
    def fields(app):
        return {'title': 'Leaf Web Browser', 'description': Path('store/description.txt').read_text(),
                'website': app.get('website') or '', 'source': 'https://github.com/chrisdiana/leaf-web-browser',
                'visibility': 'listed', 'iconTintable': str(bool(app.get('icon_tintable'))).lower()}
    # The CLI does not expose banner upload; use the same dashboard endpoint as sibling apps.
    if Path('screenshots/banner.png').exists():
        with Path('screenshots/banner.png').open('rb') as banner:
            data = fields(app)
            data['bannerPlatform'] = 'emery'
            response = session.patch(BASE + '/api/dashboard/apps/' + identifier, data=data,
                                     files={'banner': ('banner.png', banner, 'image/png')}, timeout=90)
            response.raise_for_status()
    app = get_app(identifier)
    live = app['latest_release']
    assert live['version'] == report['version'] and live['is_published']
    assert app['title'] == 'Leaf Web Browser' and app['visible'] and not app.get('unlisted')
    assert app['description'].strip() == Path('store/description.txt').read_text().strip()
    def absolute(url):
        return url if url.startswith('https://') else BASE + url
    response = requests.get(absolute(live['pbw_url']), timeout=60)
    response.raise_for_status()
    assert response.content == release.read_bytes(), 'Published PBW differs'
    Path('artifacts/store-downloaded-' + report['version'] + '.pbw').write_bytes(response.content)
    asset = next(a for a in app['assets'] if a['platform'] == 'emery')
    assert len(asset['screenshots']) == 5
    remote = {}
    for url in asset['screenshots']:
        response = requests.get(absolute(url), timeout=45)
        response.raise_for_status()
        remote[url] = Image.open(io.BytesIO(response.content)).convert('RGB')
    remaining = list(remote)
    ordered = []
    for path in report['selected_screenshots']:
        local = Image.open(path).convert('RGB')
        match = min(remaining, key=lambda u: sum(ImageStat.Stat(ImageChops.difference(remote[u], local)).mean))
        assert max(ImageStat.Stat(ImageChops.difference(remote[match], local)).mean) < 3
        ordered.append(match)
        remaining.remove(match)
    if ordered != asset['screenshots']:
        data = fields(app)
        data['screenshotOrder'] = json.dumps({'emery': ordered})
        response = session.patch(BASE + '/api/dashboard/apps/' + identifier, data=data, timeout=45)
        response.raise_for_status()
        app = get_app(identifier)
        asset = next(a for a in app['assets'] if a['platform'] == 'emery')
    assert asset['screenshots'] == ordered
    verified = []
    pairs = [*zip(report['selected_screenshots'], ordered),
             ('resources/store/icon_80x80.png', app['icon_small']), ('resources/store/icon_144x144.png', app['icon_large'])]
    if Path('screenshots/banner.png').exists():
        pairs.append(('screenshots/banner.png', asset['banner']))
    for path, url in pairs:
        response = requests.get(absolute(url), timeout=45)
        response.raise_for_status()
        remote_image = Image.open(io.BytesIO(response.content))
        local = Image.open(path)
        assert remote_image.size == local.size
        def visible(im):
            return Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im.convert('RGBA')).convert('RGB')
        error = ImageStat.Stat(ImageChops.difference(visible(remote_image), visible(local))).mean
        assert max(error) < 3, (path, error)
        verified.append({'path': path, 'url': absolute(url), 'mean_absolute_rgb_error': error})
    publication = {'app_id': identifier, 'listing_url': 'https://apps.repebble.com/' + identifier,
                   'author': 'Chris Diana', 'version': live['version'], 'published_at': live.get('published_date'),
                   'visibility': 'listed', 'download_url': absolute(live['pbw_url']),
                   'download_sha256': report['pbw_sha256'], 'download_matches_release': True,
                   'verified_assets': verified, 'pending_artwork': report['pending_preparation']}
    Path('store/published.json').write_text(json.dumps(publication, indent=2) + '\n')
    report.update({'publication': publication, 'author': 'Chris Diana', 'status': 'published; PBW and artwork verified',
                   'published': True, 'uploaded': True})
    for path in ['store/release.json', 'releases/validation-' + report['version'] + '.json']:
        Path(path).write_text(json.dumps(report, indent=2) + '\n')
    print('Published and verified: ' + publication['listing_url'])

if __name__ == '__main__':
    main()
