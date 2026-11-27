# Check framing

Run python3 -B -m unittest -v test_replay. Split the same UTF-8 stream at every byte boundary. Every split must yield the same answer. A missing newline, duplicate final or trailing fragment must yield no result. Follow RUNBOOK.md for the paired walkthrough.
