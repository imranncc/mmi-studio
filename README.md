# MMI Studio

Try a timed interview in the browser or open a standalone exercise on a Mac or iPhone. Both demos use fictional material. Keep personal recordings and real account details out of the demos.

## Web studio

The [web guide](web/README.md) walks through the timed room, recording, review and learner progress. Use Node 24, npm and Python 3. From the repository root, run

~~~sh
cd web
npm ci --ignore-scripts
npm run build
npm start
~~~

Open http://127.0.0.1:5173. The preview runs until you press Control-C. After stopping it, run the checks from the same directory.

~~~sh
npm test
npx tsc --noEmit
~~~

## Apple practice station

The [Apple guide](apple/README.md) covers the SwiftUI app for macOS 14 and iOS 17 or later. On a Mac, start from the repository root and try the offline page and the separate host walkthrough.

~~~sh
cd apple
open Sources/MMIStudio/Studio.html
node Host/demo.mjs
~~~

The host uses a silent clip, simulated transcription and a scripted reply. A debug Mac build can open the web preview on the same machine. The demos run independently and use no live tutor connection.

Run the source check before generating build products. The Swift tests require the Mac development tools.

~~~sh
python3 scripts/check-demo.py
node --test --test-concurrency=1 Host/*.test.mjs
swift test -j 4 --no-parallel
~~~

## Verification and limits

The web assessment passed the production build, type check, 94 unit tests and migration checks. ESLint reports zero errors and zero warnings. Production authentication and hosted deployment remain unverified.

Follow-up builds continued on the combined apps. Both native apps launched locally, using a Mac release build and an unsigned iPhone simulator build. The Apple checks passed 56 Node tests, 13 Swift tests on Mac and two Python tests. An offline speech model transcribed a synthetic voice clip.

Keep web and apple together when running the live-bridge and conversation-backend tests. They exercise the Apple host against the local web queue with fictional data. They cover consent changes, lost acknowledgements and private transcript access. See [the Apple guide](apple/README.md) for hardware and service checks that remain open.
