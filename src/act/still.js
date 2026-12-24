// Something done keeping still: sitting to let the hours go by (mods/calm.js), mending a wall (mods/line.js).
// A step, a blow given or taken, a guard, a jump: any of them takes the hero off it. One rule for both.
export function createStill(combat, hero) {
  let on = false; let hp = 0;
  return {
    get on() { return on; },
    begin() { on = true; hp = combat.hero.hp; },
    end() { on = false; },
    /** Whether the hero could keep still now: on his feet, hands free. */
    free() { return combat.hero.hp > 0 && !combat.hero.act && !combat.hero.guard && hero.mode === 'ground' && Math.hypot(hero.vel[0], hero.vel[2]) < 0.5; },
    /** Ends it when something took him off it; whether it is still on. */
    holds() {
      if (on && (!this.free() || combat.hero.hp < hp - 1e-6)) on = false;
      hp = combat.hero.hp;
      return on;
    },
  };
}
