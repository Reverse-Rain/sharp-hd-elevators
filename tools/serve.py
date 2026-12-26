"""Shows the websites on this computer: python3 tools/serve.py, then open http://localhost:8123/v1/"""
import http.server, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
class Files(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'                       # one connection carries many pictures, like a real web host
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
class Server(http.server.ThreadingHTTPServer): request_queue_size = 128   # the default of 5 drops pictures when many are asked for at once
Server(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8123), Files).serve_forever()
