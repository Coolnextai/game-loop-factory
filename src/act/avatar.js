// A body owns its transform. A follower samples that transform, never an attack,
// a weapon or a fighter. A physics world can also follow a custom moving body.
import { createCharacter } from './controller.js';
import { createFollowCamera } from './camera.js';
import { bindAvatar } from './avatar-binding.js';
export { bindAvatar };

export function createAvatar(phys, { body, makeBody = createCharacter, makeCamera = createFollowCamera, ...options } = {}) {
  return bindAvatar(phys, { body: body ?? makeBody(phys, options), makeCamera });
}
