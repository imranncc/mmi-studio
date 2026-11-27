import unittest
from session import Session, manifest


class ReferenceTests(unittest.TestCase):
    def setUp(self):
        self.s = Session()
        self.ok = manifest(self.s.cards)

    def test_order_is_irrelevant(self):
        self.assertFalse(self.s.ready())
        self.s.initialize(dict(reversed(list(self.ok.items()))))
        self.assertTrue(self.s.ready())

    def test_receipt_must_bind_each_name_to_its_digest(self):
        wrong = dict(zip(self.ok, reversed(list(self.ok.values()))))
        for receipt in (wrong, {}, dict(self.ok, extra="unexpected")):
            self.s.initialize(self.ok)
            with self.assertRaises(ValueError):
                self.s.initialize(receipt)
            self.assertFalse(self.s.ready())

    def test_refresh_requires_new_acknowledgement(self):
        self.s.initialize(self.ok)
        self.s.cards["access"] += " Check transit."
        self.assertFalse(self.s.ready())
        self.s.initialize(manifest(self.s.cards))
        self.assertTrue(self.s.ready())

    def test_missing_card_invalidates_readiness(self):
        self.s.initialize(self.ok)
        del self.s.cards["access"]
        self.assertFalse(self.s.ready())
