"""Shows the websites and the client's portal on this computer: python3 tools/serve.py, then open http://localhost:8123/"""
import http.server, os, re, sys
from urllib.parse import unquote, urlparse
from portal import Portal
root = os.path.abspath(os.environ.get('SITE') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); os.chdir(root)
portal = Portal(os.path.join(root, 'v2'), os.path.join(root, '.portal')); API = '/v2/api/'
class Files(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'                       # one connection carries many pictures, like a real web host
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); self.send_header('X-Content-Type-Options', 'nosniff'); super().end_headers()
    def private(self): return any(p.startswith('.') for p in unquote(urlparse(self.path).path).split('/'))   # .portal and .git are nobody's business
    def route(self, method):
        path = urlparse(self.path).path
        if path.startswith(API): return portal.handle(self, method, path[len(API):])
        if method != 'GET' or self.private(): self.close_connection = True; return self.send_error(404)
        if re.fullmatch(r'/v2/services/[a-z\d-]+/', path): self.path = '/v2/services/page/index.html'   # one page for every lift type: js/pages.js reads the address
        super().do_GET()
    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PUT(self): self.route('PUT')
    def do_HEAD(self): self.send_error(404) if self.private() else super().do_HEAD()
class Server(http.server.ThreadingHTTPServer): request_queue_size = 128   # the default of 5 drops pictures when many are asked for at once
if __name__ == '__main__': Server(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8123), Files).serve_forever()
