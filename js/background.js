/* =========================================================
   background.js  -  A decorative animated 3D background
   using Three.js. It only runs on the login screen.
   ========================================================= */

(function () {
  const canvas = document.getElementById('bg-canvas');
  if (!canvas || !window.THREE) return;

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 14;

  // A cloud of floating "books" (boxes) in soft colours
  const colors = [0x60a5fa, 0x34d399, 0xfbbf24, 0xf472b6, 0xffffff];
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.7, 0.9, 0.2);
  for (let i = 0; i < 40; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: colors[i % colors.length], transparent: true, opacity: 0.55
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set((Math.random() - 0.5) * 28, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 8);
    m.rotation.set(Math.random(), Math.random(), Math.random());
    m.userData.speed = 0.002 + Math.random() * 0.006;
    group.add(m);
  }
  scene.add(group);

  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.position.set(5, 5, 10);
  scene.add(light);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function animate() {
    group.children.forEach(m => {
      m.rotation.x += m.userData.speed;
      m.rotation.y += m.userData.speed * 1.3;
    });
    group.rotation.y += 0.0008;
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();