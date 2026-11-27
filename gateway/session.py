"""Reference readiness for a fictional interview. No file or network inputs."""
from hashlib import sha256

QUESTIONS = {
    "schedule": "Two volunteers want the same shift. How would you decide?",
    "access": "The community garden has stairs. How would you plan a meeting?",
}
CARDS = {"fairness": "Ask both volunteers about constraints.",
         "access": "Offer a reachable venue before sending invitations."}


def manifest(cards):
    if set(cards) != set(CARDS) or not all(isinstance(t, str) and t.strip()
                                          for t in cards.values()):
        raise ValueError("incomplete cards")
    return {k: sha256(v.encode()).hexdigest() for k, v in cards.items()}


class Session:
    def __init__(self):
        self.cards = dict(CARDS)
        self.confirmed = None

    def initialize(self, receipt):
        self.confirmed = None
        expected = manifest(self.cards)
        if expected != receipt:
            raise ValueError("reference mismatch")
        self.confirmed = expected

    def ready(self):
        try:
            return self.confirmed == manifest(self.cards)
        except ValueError:
            return False
