# Check a delayed turn

Run python3 -B -m unittest -v test_transport. Verify progress at seconds 0, 5, 10, 15 and 20 before completion at 25. A disconnected reader should receive no further frames. A second request remains busy until the first worker returns. A failed stream must release its slot without echoing any draft.
