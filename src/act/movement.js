// Character movement settings, independent of any level or physics instance.
export const MOVE = {
  radius: 0.3, height: 1.8, crouchHeight: 1.1, skin: 0.02,
  walk: 2.2, run: 5.5, sprint: 8.0, crouchSpeed: 1.8,
  // the body's mass on the ground: a crisp first step (up to kick m/s at kickAccel), then
  // runUp s from standing to a run, sprintUp s more to a sprint; stopTime s from a run to standing
  kick: 1.6, kickAccel: 30, runUp: 0.32, sprintUp: 0.5, stopTime: 0.22,
  // grip: how fast sideways sliding dies (m/s^2); turning slows with speed (rad/s standing, at a
  // run, at a sprint), so a run turns in an arc. An input more than pivotAt degrees off the
  // facing while moving faster than kick is a skid: brake to a stop, barely turning (skidTurn),
  // then turn round where it stands. Slower than kick it sets off fully once the facing is within
  // startFull degrees of the input, not at all beyond startNone (it turns first)
  grip: 30, turnStill: 14, turnRun: 6.5, turnSprint: 4, skidTurn: 1.5, pivotAt: 100, startFull: 45, startNone: 120,
  airAccel: 6, airDrag: 0.2, turnAir: 3.5,
  // one jump height, reached in apexTime s; falling is fallMul times faster; inside apexBand m/s
  // of the top gravity is apexMul of itself (a short float)
  jumpHeight: 1.2, apexTime: 0.36, fallMul: 1.7, apexBand: 1.0, apexMul: 0.7, maxFall: 34,
  coyote: 0.12, buffer: 0.14, wallCoyote: 0.3, // (a hook's pull that ends against a wall: a jump off it)
  // more jumps in the air before the feet are back on the ground, and more hook ropes in the air (read
  // by mods/hook.js): none in the base, given by modifiers (modifiers.js: a card)
  airJumps: 0, hookAir: 0,
  stepUp: 0.35, snap: 0.3, maxSlope: 46,
  // walking straight up a slope takes wind out of the stride: from hillAt degrees, down to hillPace of the speed at
  // maxSlope (1: none). A level whose hero may walk up steeper ground than the base says so (level.move)
  hillAt: 24, hillPace: 1,
  // a slope steeper than maxSlope: the feet skid down it, the body turns to face down; speed
  // grows with the steepness (gravity's pull along it less slideDrag) up to slideMax; the
  // player steers across at slideControl of the run speed, slideSteer m/s² to get there
  slideMax: 8, slideDrag: 3, slideControl: 0.35, slideSteer: 6, slideTurn: 5,
  // the power slide: crouch on the ground going at least powerMin m/s (or land crouching that
  // fast). Low (the crouch's height: under low roofs), the speed bleeding at powerFric +
  // powerDrag * speed m/s^2, a slope adding powerGrav * its pull along the slide (down: faster,
  // to powerMax at most from the slope; up: slower), the stick bending it at powerTurn rad/s
  // (back against it: powerBrake m/s^2 more). Over below powerEnd m/s, or when the crouch is let
  // go where there is room to stand. A jump or an action out of it keeps the speed
  powerMin: 6.2, powerFric: 2.2, powerDrag: 0.22, powerGrav: 16, powerMax: 16, powerTurn: 1.6, powerBrake: 7, powerEnd: 2.6,
  softLand: 5, hardLand: 15, softLandTime: 0.12, hardLandTime: 0.34,
  // the feet are within footR of the middle. Standing where part of that circle has no ground
  // (a beam, an edge) draws the hero toward the ground at footPull m/s, unless the player heads
  // off; nothing under the middle but ground under the feet is still standing; nothing under the
  // feet either, the body (resting on its rim) slips off at slipAccel
  footR: 0.1, footPull: 1.2, slipAccel: 14,
  // ledges: forward probes up to reach above the feet find a wall and its top
  vaultMax: 1.1, grabReach: 2.3, hangDrop: 2.05, grabVy: 3, shimmy: 1.3, hangPush: 0.25,
  vaultTime: 0.32, climbUpTime: 0.62,
  climb: 1.7, // climbable walls (tag 'climb')
  wadeDepth: 0.45, wade: 0.55, swimDepth: 1.2, floatDepth: 1.4, swim: 2.4, swimFast: 4.0, swimAccel: 7, swimReach: 2.3,
  // under water: crouch held dives at dive m/s, jump held rises at rise m/s, neither floats back
  // up at buoy m/s; with the head under the surface for breath s the hero has drowned
  dive: 2.2, rise: 2.8, buoy: 1.0, diveAccel: 8, breath: 8,
  // facing one way and moving another (locked on to a foe): at most strafe m/s
  strafe: 3.4,
};
