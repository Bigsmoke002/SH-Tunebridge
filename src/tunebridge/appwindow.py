"""App-Fenster und Programmkern verbinden – ohne Server und ohne Port.

Das Fenster lädt die Oberfläche von einer internen Adresse, die es nur in diesem Fenster gibt. Jede Anfrage an sie
nimmt das Programm selbst entgegen und gibt sie direkt an die App-Logik weiter (inproc.py):

* Linux (Qt WebEngine):     tunebridge://app/…              über einen eigenen Adress-Typ (QWebEngineUrlSchemeHandler)
* macOS (WebKit):           tunebridge://app/…              über WKURLSchemeHandler
* Windows (Edge WebView2):  http://tunebridge.localhost/…   wird im Fenster abgefangen, bevor etwas ins Netz geht

Fremde Seiten in einem Rahmen (YouTube-, Spotify-Player) kommen nicht an die App: Unter Qt prüft das der Handler am
Absender der Anfrage, sonst web/guard.py an den Kopfzeilen."""

from __future__ import annotations

import json
import threading

from . import osutil
from .inproc import Core, Reply

SCHEME = "tunebridge"
URL = "http://tunebridge.localhost/" if osutil.WINDOWS else f"{SCHEME}://app/"
ORIGIN = URL.rstrip("/")
BLANK = '<!doctype html><html style="background:#0e1013"></html>'      # bis die Oberfläche da ist: dunkel statt weiß

# YouTube verlangt von eingebetteten Playern, dass sich die App im Referer zu erkennen gibt (sonst „Fehler 153“). Eine
# interne Adresse schickt der Browser nicht mit – deshalb steht dort die öffentliche Seite der App, ohne weitere Daten.
REFERER = b"https://shtunebridge.bs002.de/"
REFERER_HOSTS = ("youtube.com", "youtube-nocookie.com")

OLD_ORIGIN = "http://127.0.0.1:8765/"      # bis v0.14: hier lag, was sich die Oberfläche gemerkt hat (Lautstärke, Sortierung …)
READ_OLD = "(() => { try { return JSON.stringify(localStorage) } catch (e) { return '{}' } })()"

LENGTH = "x-tb-length"                      # Kopf mit der genauen Länge des Inhalts (index.html), nur für Qt nötig
MAX_BODY = 320 * 1024 * 1024               # etwas mehr als die größte erlaubte Datei (dataexport.MAX_UPLOAD)
SMALL_BODY = 1024 * 1024                   # so viel wird ohne Längenangabe angenommen

_keep: list = []      # Qt/.NET/ObjC geben Handler frei, sobald Python sie nicht mehr hält


def _is_app(url: str) -> bool:
    return url == ORIGIN or url.startswith(URL)


# ------------------------------------------------------------------ Umzug der gemerkten Einstellungen (einmalig)
def _needs_move(core: Core) -> bool:
    try:
        return not core.call("GET", "/api/ui-state", timeout=10).json().get("moved")
    except Exception:  # noqa: BLE001
        return False


def _moved(core: Core, raw: str | None) -> None:
    try:
        d = json.loads(raw or "{}")
    except ValueError:
        d = {}
    core.submit("POST", "/api/ui-state/move", {"content-type": "application/json"},
                json.dumps({"old": d if isinstance(d, dict) else {}}).encode())


# ------------------------------------------------------------------ Einstieg
def prepare(core: Core) -> None:
    """Vor dem ersten Fenster aufrufen."""
    if osutil.LINUX:
        _qt_register()
    elif osutil.MACOS:
        _cocoa_register(core)


def attach(win, core: Core) -> None:
    """Fenster an den Programmkern hängen (nach create_window, vor start)."""
    if osutil.LINUX:
        win.events.before_show += lambda: _qt_attach(win, core)
    elif osutil.WINDOWS:
        win.events.before_show += lambda: _edge_attach(win, core)
    else:
        def initialized(_renderer=None):
            win.real_url = URL       # direkt setzen: über create_window(url=…) würde pywebview einen eigenen Server starten
        win.events.initialized += initialized


# ------------------------------------------------------------------ Linux: Qt WebEngine
def _qt_register() -> None:
    from PySide6.QtWebEngineCore import QWebEngineUrlScheme
    if QWebEngineUrlScheme.schemeByName(SCHEME.encode()).name():
        return
    s = QWebEngineUrlScheme(SCHEME.encode())
    s.setSyntax(QWebEngineUrlScheme.Syntax.Host)
    f = QWebEngineUrlScheme.Flag
    s.setFlags(f.SecureScheme | f.CorsEnabled | f.FetchApiAllowed)
    QWebEngineUrlScheme.registerScheme(s)


def _qt_body(dev, head: dict[str, str]) -> bytes:
    """Inhalt einer Anfrage lesen – nie mit readAll(): Qt (6.12) erkennt das Ende nur, wenn der Inhalt genau in die
    Lesegröße passt, und liefert ihn sonst endlos von vorn. Das hat in einem Test binnen Sekunden den ganzen
    Arbeitsspeicher gefüllt. Deshalb: genaue Länge aus dem Kopf und genau ein Lesevorgang."""
    name = next((k for k in head if k.lower() == LENGTH), None)
    size = int(head.pop(name)) if name else 0
    if dev is None:
        return b""
    if not dev.isOpen():
        from PySide6.QtCore import QIODevice
        dev.open(QIODevice.OpenModeFlag.ReadOnly)
    if size > MAX_BODY:
        raise ValueError("Datei ist zu groß (max. 300 MB)")
    body = bytes(dev.read(size or SMALL_BODY))
    if len(body) != size if name else len(body) >= SMALL_BODY:
        raise ValueError("Die Daten kamen unvollständig an – bitte nochmal versuchen")
    return body


def _qt_classes():
    """Erst hier definieren: PySide6 gibt es nur unter Linux (Windows/macOS haben andere Fenster)."""
    import shiboken6
    from PySide6.QtCore import QBuffer, QByteArray, QIODevice, Qt, QUrl, Signal
    from PySide6.QtWebEngineCore import QWebEngineUrlRequestInterceptor, QWebEngineUrlRequestJob, QWebEngineUrlSchemeHandler

    full = QUrl.ComponentFormattingOption.FullyEncoded

    class Handler(QWebEngineUrlSchemeHandler):
        finished = Signal(object, object)

        def __init__(self, core: Core, parent=None):
            super().__init__(parent)
            self.core = core
            self.finished.connect(self._reply, Qt.ConnectionType.QueuedConnection)   # Antworten gehören in den Fenster-Thread

        def requestStarted(self, job):
            url, method = job.requestUrl(), bytes(job.requestMethod()).decode("latin-1")
            target = url.path(full) + (f"?{url.query(full)}" if url.hasQuery() else "")
            sender = job.initiator().toString().rstrip("/")
            if sender and sender != ORIGIN and not (method == "GET" and target == "/"):
                job.fail(QWebEngineUrlRequestJob.Error.RequestDenied)      # fremde Seite im Rahmen
                return
            head = {}
            for k, v in job.requestHeaders().items():
                head[bytes(k).decode("latin-1")] = bytes(v[0] if isinstance(v, (list, tuple)) else v).decode("latin-1")
            if head.get("Origin", ORIGIN) == ORIGIN:      # z. B. bei Schriften schickt Qt die eigene Adresse mit – geprüft ist sie oben
                head.pop("Origin", None)
            try:
                body = _qt_body(job.requestBody(), head) if method not in ("GET", "HEAD") else b""
            except ValueError as e:
                self._reply(job, Reply(413, [("content-type", "application/json")], json.dumps({"detail": str(e)}).encode()))
                return
            fut = self.core.submit(method, target, head, body)
            fut.add_done_callback(lambda f, j=job: self._done(j, f))

        def _done(self, job, fut) -> None:
            try:
                r = fut.result()
            except BaseException as e:  # noqa: BLE001 – auch Abbruch beim Beenden
                r = Reply(500, [("content-type", "application/json")], json.dumps({"detail": str(e)}).encode())
            try:
                self.finished.emit(job, r)
            except RuntimeError:       # Fenster ist schon zu
                pass

        def _reply(self, job, r: Reply) -> None:
            if not shiboken6.isValid(job):      # Seite hat die Anfrage inzwischen abgebrochen
                return
            # Qt kann keinen Statuscode melden – die Oberfläche liest ihn aus diesem Kopf (index.html)
            head = {QByteArray(b"X-TB-Status"): [QByteArray(str(r.status).encode())]}
            for k, v in r.headers:
                if k.lower() not in ("content-type", "content-length"):
                    head.setdefault(QByteArray(k.encode("latin-1")), []).append(QByteArray(v.encode("latin-1")))
            job.setAdditionalResponseHeaders(head)
            buf = QBuffer(job)
            buf.setData(QByteArray(r.body))
            buf.open(QIODevice.OpenModeFlag.ReadOnly)
            job.reply(QByteArray(r.header("content-type", "application/octet-stream").encode("latin-1")), buf)

    class Referer(QWebEngineUrlRequestInterceptor):
        def interceptRequest(self, info):
            host = info.requestUrl().host()
            if host.endswith(REFERER_HOSTS):
                info.setHttpHeader(QByteArray(b"Referer"), QByteArray(REFERER))

    return Handler, Referer


def _qt_attach(win, core: Core) -> None:
    from PySide6.QtCore import QByteArray, QTimer, QUrl
    view = win.native
    profile = view.profile
    handler_cls, referer_cls = _qt_classes()
    handler, referer = handler_cls(core, profile), referer_cls(profile)
    _keep.extend((handler, referer))
    profile.installUrlSchemeHandler(QByteArray(SCHEME.encode()), handler)
    profile.setUrlRequestInterceptor(referer)

    def show_app():
        view.webview.setUrl(QUrl(URL))

    if not _needs_move(core):
        show_app()
        return
    # Einmalig: Was sich die Oberfläche unter der alten Adresse gemerkt hat, herüberholen. setHtml mit Basis-Adresse
    # öffnet nur deren Speicher – es wird nichts geladen und nichts verbunden.
    from PySide6.QtWebEngineCore import QWebEnginePage
    old = QWebEnginePage(profile, view)
    state = {"done": False}

    def finish(raw=None):
        if state["done"]:
            return
        state["done"] = True
        _moved(core, raw)
        show_app()
        old.deleteLater()
    old.loadFinished.connect(lambda ok: old.runJavaScript(READ_OLD, 0, finish))
    QTimer.singleShot(4000, old, finish)
    old.setHtml("<!doctype html>", QUrl(OLD_ORIGIN))


# ------------------------------------------------------------------ Windows: Edge WebView2
def _edge_attach(win, core: Core) -> None:
    import ctypes

    import clr  # noqa: F401 – pythonnet, von pywebview geladen
    from System import Action, Array, Byte, IntPtr
    from System.IO import MemoryStream
    from System.Runtime.InteropServices import Marshal

    view = win.native.browser.webview
    moving = {"on": _needs_move(core)}
    page = ("<!doctype html><script>fetch('/__umzug',{method:'POST',body:JSON.stringify(localStorage)})"
            f".finally(()=>location.replace({json.dumps(URL)}))</script>")

    def to_stream(data: bytes):
        s = MemoryStream()
        if data:
            arr = Array.CreateInstance(Byte, len(data))
            Marshal.Copy(IntPtr(ctypes.cast(ctypes.c_char_p(data), ctypes.c_void_p).value), arr, 0, len(data))
            s.Write(arr, 0, len(data))
            s.Position = 0
        return s

    def from_stream(content) -> bytes:
        if content is None:
            return b""
        s = MemoryStream()
        content.CopyTo(s)
        arr = s.ToArray()
        if not arr.Length:
            return b""
        buf = ctypes.create_string_buffer(arr.Length)
        Marshal.Copy(arr, 0, IntPtr(ctypes.addressof(buf)), arr.Length)
        return buf.raw

    def answer(args, r: Reply) -> None:
        head = "\r\n".join(f"{k}: {v}" for k, v in r.headers if k.lower() != "content-length")
        args.Response = view.CoreWebView2.Environment.CreateWebResourceResponse(to_stream(r.body), r.status, "OK", head)

    def requested(_sender, args):
        url = str(args.Request.Uri)
        method = str(args.Request.Method)
        if moving["on"] and url.startswith(OLD_ORIGIN + "__umzug"):
            if method == "POST":
                moving["on"] = False
                _moved(core, from_stream(args.Request.Content).decode("utf-8", "replace"))
                answer(args, Reply(200, [("content-type", "application/json")], b"{}"))
            else:
                answer(args, Reply(200, [("content-type", "text/html; charset=utf-8")], page.encode()))
            return
        if not _is_app(url):
            return
        head = {str(h.Key): str(h.Value) for h in args.Request.Headers}
        body = from_stream(args.Request.Content) if method not in ("GET", "HEAD") else b""
        wait = args.GetDeferral()
        fut = core.submit(method, url[len(ORIGIN):].partition("#")[0] or "/", head, body)

        def done(f):
            def finish():
                try:
                    try:
                        r = f.result()
                    except BaseException as e:  # noqa: BLE001
                        r = Reply(500, [("content-type", "application/json")], json.dumps({"detail": str(e)}).encode())
                    answer(args, r)
                finally:
                    wait.Complete()
            try:
                view.BeginInvoke(Action(finish))       # Antworten gehören in den Fenster-Thread
            except Exception:  # noqa: BLE001 – Fenster ist schon zu
                pass
        fut.add_done_callback(done)

    def ready(sender, args):
        if not args.IsSuccess:
            return
        view.CoreWebView2.WebResourceRequested += requested     # Filter „alles“ setzt pywebview schon
        view.CoreWebView2.Navigate(OLD_ORIGIN + "__umzug" if moving["on"] else URL)

    _keep.extend((requested, ready))
    view.CoreWebView2InitializationCompleted += ready


# ------------------------------------------------------------------ macOS: WebKit
def _cocoa_register(core: Core) -> None:
    """WebKit nimmt eigene Adress-Typen nur über die Konfiguration an, bevor das Fenster entsteht. pywebview legt sie
    selbst an – deshalb bekommt sein Modul eine Konfiguration, in der unser Typ schon eingetragen ist."""
    import objc
    from Foundation import NSData, NSHTTPURLResponse, NSObject
    from PyObjCTools import AppHelper
    from webview.platforms import cocoa

    real = cocoa.WebKit
    active: set[int] = set()

    class TunebridgeScheme(NSObject, protocols=[objc.protocolNamed("WKURLSchemeHandler")]):
        def webView_startURLSchemeTask_(self, _view, task):
            req = task.request()
            url, method = req.URL(), str(req.HTTPMethod() or "GET")
            target = str(url.absoluteString())[len(ORIGIN):].partition("#")[0] or "/"
            head = {str(k): str(v) for k, v in (req.allHTTPHeaderFields() or {}).items()}
            sender = head.get("Origin") or ""
            if sender not in ("", "null", ORIGIN):
                head["Origin"] = sender                 # fremder Rahmen: guard.py lehnt ab
            else:
                head.pop("Origin", None)
            body = _nsdata(req.HTTPBody()) or _stream(req.HTTPBodyStream())
            ident = objc.pyobjc_id(task)
            active.add(ident)

            def done(f):
                try:
                    r = f.result()
                except BaseException as e:  # noqa: BLE001
                    r = Reply(500, [("content-type", "application/json")], json.dumps({"detail": str(e)}).encode())

                def finish():
                    if ident not in active:             # inzwischen abgebrochen – WebKit wirft sonst einen Fehler
                        return
                    active.discard(ident)
                    fields = dict(r.headers)
                    fields["Content-Length"] = str(len(r.body))
                    task.didReceiveResponse_(NSHTTPURLResponse.alloc().initWithURL_statusCode_HTTPVersion_headerFields_(
                        url, r.status, "HTTP/1.1", fields))
                    if r.body:
                        task.didReceiveData_(NSData.dataWithBytes_length_(r.body, len(r.body)))
                    task.didFinish()
                AppHelper.callAfter(finish)
            core.submit(method, target, head, body).add_done_callback(done)

        def webView_stopURLSchemeTask_(self, _view, task):
            active.discard(objc.pyobjc_id(task))

    def _nsdata(d) -> bytes:
        return bytes(d) if d is not None and d.length() else b""

    def _stream(s) -> bytes:
        if s is None:
            return b""
        s.open()
        out = bytearray()
        try:
            while True:
                n, part = s.read_maxLength_(None, 1 << 16)
                if n <= 0:
                    return bytes(out)
                out += bytes(part[:n])
        finally:
            s.close()

    handler = TunebridgeScheme.alloc().init()
    _keep.append(handler)

    class _Config:
        @staticmethod
        def alloc():
            return _Config

        @staticmethod
        def init():
            c = real.WKWebViewConfiguration.alloc().init()
            c.setURLSchemeHandler_forURLScheme_(handler, SCHEME)
            return c

    class _WebKit:
        WKWebViewConfiguration = _Config

        def __getattr__(self, name):
            return getattr(real, name)

    cocoa.WebKit = _WebKit()


def wait_ready(state: dict, seconds: float) -> bool:
    """Wartet, bis die Oberfläche gemeldet hat, dass sie fertig geladen ist (für Tests)."""
    ev = threading.Event()
    for _ in range(int(seconds * 10)):
        if state.get("ready"):
            return True
        ev.wait(0.1)
    return False
