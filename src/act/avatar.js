// A body owns its transform. A follower samples that transform, never an attack,
// a weapon or a fighter. A physics world can also follow a custom moving body.
import { createCharacter } from './controller.js';
import { createFollowCamera } from './camera.js';

export function createAvatar(phys, { body, makeBody = createCharacter, makeCamera = createFollowCamera, ...options } = {}) {
  const actor = body ?? makeBody(phys, options);
  function follow(options = {}) {
    const camera = makeCamera(phys, { exclude: actor.collider, ...options });
    camera.reset({ target: actor.feet, yaw: actor.yaw });
    return camera;
  }
  return { body: actor, follow };
}
