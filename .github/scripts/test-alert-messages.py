"""Sends alerts through a real Alertmanager with our settings to a pretend Discord, and checks the messages.

  python3 test-alert-messages.py <alertmanager.yaml> <command that starts Alertmanager>

{dir} in the command becomes a folder with "alertmanager.yaml" and "discord/url".
"""
import json
import pathlib
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ALERTMANAGER = 'http://127.0.0.1:9093'
messages = []


class Discord(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        messages.append(body['embeds'][0])
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def wait(what, ready, seconds=40):
    end = time.time() + seconds
    while time.time() < end:
        try:
            if ready():
                return
        except OSError:
            pass
        time.sleep(0.5)
    sys.exit(f'waited {seconds} s for: {what}\nmessages: {json.dumps(messages, indent=2)}')


def send(alerts):
    request = urllib.request.Request(
        f'{ALERTMANAGER}/api/v2/alerts', json.dumps(alerts).encode(), {'Content-Type': 'application/json'})
    urllib.request.urlopen(request, timeout=5).close()


def alert(name, summary, dashboard=None, **labels):
    annotations = {'summary': summary, **({'dashboard': dashboard} if dashboard else {})}
    return {'labels': {'alertname': name, 'severity': 'critical', **labels}, 'annotations': annotations}


def find(*parts):
    return [m for m in messages if all(p in m['title'] + '\n' + m['description'] for p in parts)]


folder = pathlib.Path(tempfile.mkdtemp())
settings = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
assert '/etc/alertmanager/discord/url' in settings, 'the address must come from the secret'
# Without the waiting times of the real cluster.
settings = settings.replace('group_wait: 30s', 'group_wait: 1s').replace('group_interval: 5m', 'group_interval: 2s')
server = HTTPServer(('127.0.0.1', 0), Discord)
threading.Thread(target=server.serve_forever, daemon=True).start()
(folder / 'discord').mkdir()
address = folder / 'discord' / 'url'
address.write_text(f'http://127.0.0.1:{server.server_port}/api/webhooks/1/test\n')
command = [part.replace('{dir}', str(folder)) for part in sys.argv[2:]]
if command[0] != 'docker':
    settings = settings.replace('/etc/alertmanager/discord/url', address.as_posix())
(folder / 'alertmanager.yaml').write_text(settings, encoding='utf-8')
folder.chmod(0o755)

process = subprocess.Popen(command)
try:
    wait('Alertmanager', lambda: urllib.request.urlopen(f'{ALERTMANAGER}/-/ready', timeout=2).status == 200)
    service = dict(team='team-orders', project='online-orders', service='payments')
    down = alert('ServiceDown', 'online-orders-payments has no available pod.', **service)
    database = alert('DatabaseDown', 'The database is not ready.', **service)
    send([
        down,
        database,
        alert('PortalDown', 'The portal has no available pod.', '/d/idp-portal',
              team='platform', project='idp', service='portal'),
        alert('Watchdog', 'always on'),
        alert('NodeClockSkew', 'about the shared server'),
    ])
    wait('one message for both alerts of payments', lambda: find(
        '🔴 Problem: online-orders / payments',
        '**ServiceDown** (critical): online-orders-payments has no available pod.',
        '**DatabaseDown** (critical): The database is not ready.',
        'Team: team-orders',
        'http://localhost:18030/d/idp-service?var-namespace=team-orders&var-service=online-orders-payments'))
    wait('the message about the portal', lambda: find(
        '🔴 Problem: idp / portal', 'Team: platform', 'http://localhost:18030/d/idp-portal'))
    ended = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 1))
    started = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 60))
    send([{**a, 'startsAt': started, 'endsAt': ended} for a in (down, database)])
    wait('the message that it is solved', lambda: find(
        '✅ Solved: online-orders / payments', '**ServiceDown** is solved.', '**DatabaseDown** is solved.'))
    time.sleep(3)
    assert not find('Watchdog') and not find('NodeClockSkew'), 'alerts without a team must not be sent'
    assert len(messages) == 3, f'3 messages expected: {json.dumps(messages, indent=2)}'
finally:
    process.terminate()
    process.wait(20)
for m in messages:
    print(f"{m['title']}\n{m['description']}\n")
print('OK')
