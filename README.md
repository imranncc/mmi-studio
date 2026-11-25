# MMI Studio

Practice timed interview stations in a local web app. The sample library helper, 46 course cases and eight rehearsal stations are fictional. The exercises demonstrate the software and have no official assessment status.

## Run the demo

Use Node 24, npm and Python 3. From the project directory, run

~~~sh
npm ci --ignore-scripts
npm run build
npm start
~~~

Open http://127.0.0.1:5173 and select Learner A. Open Test room, choose a station and run the equipment check. For the guided course, finish three baseline answers to unlock the library. Sign out in Settings & connection to try Learner B.

The preview binds to loopback. Anyone on this machine can select either profile. Use synthetic examples only. No external account, AI service, API key or hosted configuration is needed. The optional env.example file shows the port setting for an ignored .env.local file. Keep the default port for tests. Never deploy the demo identity adapter.

Stop the preview with Control-C to discard server storage. Media drafts can persist in browser storage after interruption. Use a separate browser profile and clear site data after testing.

## Verify the demo

Stop any running preview before starting the emulator checks. The generator replaces only the bundled fictional pack and reads no learner records.

~~~sh
python3 scripts/import-pack.py
npm test
npx --no-install tsc --noEmit
npm run build
node scripts/preview.mjs native-api-smoke journey test-room-backend recording-upload-backend bridge-faults conversation-backend privacy live-bridge
~~~

With Python Playwright and Chrome installed, run the browser checks separately.

~~~sh
node scripts/preview.mjs browser
~~~

The harness uses disposable database and object storage, simulated tutor replies and synthetic browser media. The journey drives the course API. The browser checks use desktop Chrome and a reduced viewport. Verify physical device permissions, keyboard behavior and background recovery on target hardware before using the app beyond this demo.
