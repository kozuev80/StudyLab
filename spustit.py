from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
import webbrowser
if __name__ == '__main__':
    server=ThreadingHTTPServer(('127.0.0.1',8765),partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parent)))
    print('StudyLab: http://localhost:8765/ (ukonceni Ctrl+C)')
    webbrowser.open('http://localhost:8765/')
    server.serve_forever()
