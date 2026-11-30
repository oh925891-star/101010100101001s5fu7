<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>공원 AR 미리보기</title>
  <link rel="icon" href="data:,">
  <script type="importmap">
  {
    "imports": {
      "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
      "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
    }
  }
  </script>
  <style>
    body { margin: 0; overflow: hidden; background: #252a30; color: white; font-family: sans-serif; }
    canvas { display: block; }
    #status { position: fixed; inset: 0; display: grid; place-items: center; pointer-events: none; }
  </style>
</head>
<body>
  <div id="status" role="status">공원을 불러오는 중입니다.</div>
  <script type="module">
    import * as THREE from "three";
    import { OrbitControls } from "three/addons/controls/OrbitControls.js";
    import { configureParkRenderer, createPark } from "./park.js";

    const status = document.getElementById("status");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x252a30);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    configureParkRenderer(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.setAttribute("aria-label", "공원과 조감도 3D 미리보기");
    document.body.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(40, 1, 0.005, 25);
    camera.position.set(0, -0.045, 1.15 * Math.max(1, innerHeight / innerWidth));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -0.045, 0);
    controls.minDistance = 0.04;
    controls.maxDistance = 8;
    controls.update();

    const park = createPark();
    park.group.rotation.x = THREE.MathUtils.degToRad(-55);
    scene.add(park.group);

    function resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    }
    window.addEventListener("resize", resize);
    resize();

    try {
      const { mixer } = await park.ready;
      const clock = new THREE.Clock();
      status.remove();
      renderer.setAnimationLoop(() => {
        if (mixer) mixer.update(Math.min(clock.getDelta(), 0.1));
        renderer.render(scene, camera);
      });
    } catch (error) {
      status.textContent = "공원을 불러올 수 없습니다.";
      console.error("공원 로딩 오류", error);
    }
  </script>
</body>
</html>
