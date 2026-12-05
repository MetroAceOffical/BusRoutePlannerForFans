"""Serve the editable bus map on this computer only."""
from functools import partial
from hashlib import sha256
from http.client import HTTPConnection, HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

APP = Path(__file__).resolve().parent / 'tools' / 'amap-check'
HOST, PORT = '127.0.0.1', 4897
URL = f'http://{HOST}:{PORT}/'
SOURCE = sha256(str(APP).encode()).hexdigest()


class Preview(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def send_head(self):
        path = Path(self.translate_path(self.path)).resolve()
        if (self.headers.get('Host') != f'{HOST}:{PORT}'
                or not path.is_relative_to(APP)
                or (path != APP and path.suffix not in {'.html', '.mjs', '.js', '.css', '.jpg', '.svg', '.png', '.webp'})):
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-MetroAce-Preview', SOURCE)
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False


def already_running():
    conn = HTTPConnection(HOST, PORT, timeout=2)
    try:
        conn.request('HEAD', '/')
        r = conn.getresponse()
        return r.status == 200 and r.getheader('X-MetroAce-Preview') == SOURCE
    except (OSError, HTTPException):
        return False
    finally:
        conn.close()


def main():
    background = '--background' in sys.argv
    try:
        server = Server((HOST, PORT), partial(Preview, directory=str(APP)))
    except OSError:
        if not already_running():
            sys.exit(f'无法使用本机端口 {PORT}。请检查是否被其他程序占用。')
        if not background:
            webbrowser.open(URL)
        return
    with server:
        if background:
            # A session started without a console exits after four idle hours.
            server.timeout = 4 * 60 * 60
            server.handle_timeout = sys.exit
            while True:
                server.handle_request()
        print(f'公交漫游地图本地预览  {URL}\n保存改动后刷新浏览器即可。按 Ctrl+C 停止。', flush=True)
        webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
