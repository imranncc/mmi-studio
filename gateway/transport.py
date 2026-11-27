"""A native client's request boundary, exercised entirely in memory."""
import json
from session import QUESTIONS

HEADERS = {"X-MMI-Client": "Natively"}
LIMIT = 512


def request(method, path, headers, payload, gateway):
    if (method, path) == ("GET", "/health"):
        return 200, {"running": True, "ready": gateway.session.ready(),
                     "busy": gateway.active is not None}
    if (method, path) != ("POST", "/answer"):
        return 404, {}
    fields = {k.lower(): v for k, v in headers.items()}
    if len(fields) != len(headers) or "origin" in fields or fields.get("x-mmi-client") != "Natively":
        return 403, {}
    if not isinstance(payload, bytes) or not 0 < len(payload) <= LIMIT:
        return 400, {}
    try:
        item = json.loads(payload.decode("utf-8"), object_pairs_hook=unique)
        if type(item) is not dict or set(item) != {"scenario"} or item["scenario"] not in QUESTIONS:
            return 400, {}
    except (ValueError, TypeError):
        return 400, {}
    if not gateway.session.ready():
        return 409, {"state": "refresh"}
    if gateway.active is not None:
        return 409, {"state": "busy"}
    gateway.active = Turn(item["scenario"], gateway.session)
    return 200, gateway.active


def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate field")
    return dict(pairs)


class Turn:
    def __init__(self, scenario, session):
        self.scenario = scenario
        self.snapshot = dict(session.confirmed)
        self.frames = []
        self.connected = True
        self.emit("progress", "Preparing")

    def emit(self, kind, text):
        if self.connected:
            self.frames.append((json.dumps({"kind": kind, "answer": text}) + "\n").encode())

    def disconnect(self):
        self.connected = False


class Gateway:
    def __init__(self, session):
        self.session = session
        self.active = None

    def run(self, turn, events):
        if self.active is None or turn is not self.active:
            raise ValueError("inactive turn")
        due = 5
        last = 0
        try:
            for second, kind, text in events:
                if type(second) is not int or second < last or second > 30:
                    break
                last = second
                while due < second:
                    turn.emit("progress", f"Waiting {due}s")
                    due += 5
                if kind == "partial":
                    continue
                if (kind == "completed" and isinstance(text, str) and text.strip()
                        and self.session.ready() and turn.snapshot == self.session.confirmed):
                    turn.emit("final", text)
                    return
                break
            turn.emit("error", "No completed answer")
        except Exception:
            turn.emit("error", "Transport stopped")
        finally:
            self.active = None
