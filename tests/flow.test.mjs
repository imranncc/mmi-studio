import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialState,nextTask,feedbackOpen,learningOpen,reserveAssignments,exitResult,ids} from '../lib/flow.mjs';
const pack=JSON.parse(readFileSync(new URL('../lib/pack-data.json',import.meta.url)));