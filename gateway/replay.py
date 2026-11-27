"""Replay fictional native client frames without opening a listener."""
import json
from session import Session, manifest, QUESTIONS
from transport import Gateway, HEADERS, request, unique


def read(chunks):
    buffer = b""
    result = None
    for chunk in chunks:
        buffer += chunk
        while b"\n" in buffer:
            line, buffer = buffer.split(b"\n", 1)
            item = json.loads(line.decode(), object_pairs_hook=unique)
            if (result is not None or not isinstance(item, dict)
                    or set(item) != {"kind", "answer"} or not isinstance(item["answer"],str)
                    or not item["answer"].strip()):
                raise ValueError("invalid frame")
            if item["kind"] == "final":
                result = item["answer"]
            elif item["kind"] != "progress":
                raise ValueError("turn failed")
    if buffer or result is None:
        raise ValueError("incomplete stream")
    return result


def replay(scenario):
    s = Session()
    s.initialize(manifest(s.cards))
    g = Gateway(s)
    status, turn = request("POST", "/answer", HEADERS,
                           json.dumps({"scenario": scenario}).encode(), g)
    if status != 200:
        raise ValueError("unknown scenario")
    card = {"schedule":"fairness", "access":"access"}[turn.scenario]
    g.run(turn, [(1,"partial","Draft"),(25,"completed",s.cards[card])])
    return turn.frames, read(turn.frames)


if __name__ == "__main__":
    for key, question in QUESTIONS.items():
        frames, answer = replay(key)
        print(question)
        print("Progress frames", len(frames)-1)
        print(answer)
