// Both implementations are supplied, so this port has no controller or camera
// dependencies. Each new view starts at the body's current transform.
export function bindAvatar(phys, { body, makeCamera }) {
  function follow(options = {}) {
    const camera = makeCamera(phys, { exclude: body.collider, ...options });
    camera.reset({ target: body.feet, yaw: body.yaw });
    return camera;
  }
  return { body, follow };
}
