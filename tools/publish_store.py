"""Publish the authorized release using the official CLI and dashboard API."""
from pathlib import Path
import hashlib, io, json, os, shutil, subprocess, zipfile
import requests
from PIL import Image, ImageChops, ImageStat, ImageDraw
from pebble_tool.account import get_account

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://appstore-api.repebble.com'

def comparison(image, platform):
    rgb = image.convert('RGB')
    if platform == 'gabbro':
        mask = Image.new('L', image.size, 0)
        ImageDraw.Draw(mask).ellipse((0, 0, image.width-1, image.height-1), fill=255)
        rgb = Image.composite(rgb, Image.new('RGB', image.size, 'black'), mask)
    return rgb


def main():
    os.chdir(ROOT)
    report = json.loads(Path('store/release.json').read_text())
    assert all('banner' in item.lower() for item in report['pending_preparation']), 'Finish release preparation first'
    platforms = report.get('platforms', ['emery'])
    shots_by_platform = report.get('selected_screenshots_by_platform') or {
        platform: [path for path in report['selected_screenshots'] if Path(path).name.startswith(platform + '_')]
        for platform in platforms}
    assert set(shots_by_platform) == set(platforms), 'Screenshot groups must match release platforms'
    assert all(len(shots_by_platform[platform]) == 5 for platform in platforms), 'Five screenshots per platform required'
    screenshots = [path for platform in platforms for path in shots_by_platform[platform]]
    assert len(screenshots) == len(set(screenshots)), 'Duplicate screenshot selection'
    release = Path(report['pbw'])
    assert hashlib.sha256(release.read_bytes()).hexdigest() == report['pbw_sha256']
    with zipfile.ZipFile(release) as bundle:
        info = json.loads(bundle.read('appinfo.json'))
        assert info['targetPlatforms'] == platforms, 'PBW platforms differ from the approved release report'
        known = {'aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro'}
        bundled = {name.split('/')[0] for name in bundle.namelist() if name.split('/')[0] in known}
        assert bundled == set(platforms), 'PBW contains an unapproved platform'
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
                   '--no-gif-all-platforms', '--screenshots', *screenshots]
        if existing:
            command.insert(command.index('--screenshots'), '--replace-screenshots')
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
        assert Image.open('screenshots/banner.png').size == (720, 320)
        for platform in platforms:
            with Path('screenshots/banner.png').open('rb') as banner:
                data = fields(app)
                data['bannerPlatform'] = platform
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
    assets = {asset['platform']: asset for asset in app['assets']}
    orders = {}
    for platform in platforms:
        assert platform in assets, 'Missing store assets for ' + platform
        asset = assets[platform]
        assert len(asset['screenshots']) == 5, 'Expected five store screenshots for ' + platform
        remote = {}
        for url in asset['screenshots']:
            response = requests.get(absolute(url), timeout=45)
            response.raise_for_status()
            remote[url] = comparison(Image.open(io.BytesIO(response.content)), platform)
        remaining = list(remote)
        ordered = []
        for path in shots_by_platform[platform]:
            local = comparison(Image.open(path), platform)
            candidates = [url for url in remaining if remote[url].size == local.size]
            assert candidates, 'Missing matching screenshot dimensions for ' + path
            match = min(candidates, key=lambda url: sum(ImageStat.Stat(ImageChops.difference(remote[url], local)).mean))
            assert max(ImageStat.Stat(ImageChops.difference(remote[match], local)).mean) < 3
            ordered.append(match)
            remaining.remove(match)
        orders[platform] = ordered
    if any(orders[platform] != assets[platform]['screenshots'] for platform in platforms):
        data = fields(app)
        data['screenshotOrder'] = json.dumps(orders)
        response = session.patch(BASE + '/api/dashboard/apps/' + identifier, data=data, timeout=45)
        response.raise_for_status()
        app = get_app(identifier)
        assets = {asset['platform']: asset for asset in app['assets']}
    verified = []
    pairs = []
    for platform in platforms:
        assert assets[platform]['screenshots'] == orders[platform]
        pairs.extend((platform, path, url) for path, url in zip(shots_by_platform[platform], orders[platform]))
        if Path('screenshots/banner.png').exists():
            pairs.append((platform, 'screenshots/banner.png', assets[platform]['banner']))
    pairs.extend([(None, 'resources/store/icon_80x80.png', app['icon_small']),
                  (None, 'resources/store/icon_144x144.png', app['icon_large'])])
    for platform, path, url in pairs:
        response = requests.get(absolute(url), timeout=45)
        response.raise_for_status()
        remote_image = Image.open(io.BytesIO(response.content))
        local = Image.open(path)
        assert remote_image.size == local.size
        def visible(im):
            return Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im.convert('RGBA')).convert('RGB')
        remote_visible, local_visible = visible(remote_image), visible(local)
        if platform == 'gabbro' and Path(path).name.startswith('gabbro_'):
            remote_visible, local_visible = comparison(remote_visible, platform), comparison(local_visible, platform)
        error = ImageStat.Stat(ImageChops.difference(remote_visible, local_visible)).mean
        assert max(error) < 3, (path, error)
        item = {'path': path, 'url': absolute(url), 'mean_absolute_rgb_error': error}
        if platform is not None:
            item['platform'] = platform
        verified.append(item)
    publication = {'app_id': identifier, 'listing_url': 'https://apps.repebble.com/' + identifier,
                   'author': 'Chris Diana', 'platforms': platforms, 'version': live['version'], 'published_at': live.get('published_date'),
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
