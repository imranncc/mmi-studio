// Course drills retain their saved split timing. Test room stations use the
// combined read-and-respond assessment window.
export const basePreparationSeconds = 120;
export const baseResponseSeconds = 240;
export const answerMultiplier = 1;
export const defaultResponseSeconds = baseResponseSeconds * answerMultiplier;
export const testRoomBaseStationSeconds = 8 * 60;
export const testRoomStationSeconds = testRoomBaseStationSeconds * answerMultiplier;
export const testRoomTransitionSeconds = 10;
export const testRoomRestSeconds = 120;
