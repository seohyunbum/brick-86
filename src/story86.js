/* =========================================================================
 * story86.js — 「86 · 제1화 여든여섯 번째 새벽」 연출부
 *
 * 세트를 짓고, 시간을 굴리고, 컷을 자르고, 카메라와 자막을 움직인다.
 *   대본(무엇을 언제)       → story-script.js
 *   배우(누가 어떻게)       → story-acts.js
 *   세트·소품(무엇으로)     → story-set.js
 * story-app.js 가 렌더러를 들고 이 모듈을 프레임마다 부른다.
 *
 * 아동안전: 상대는 사람도 동물도 아닌 무인 기계뿐이고, 부서질 때는 브릭이 팝 하고
 * 흩어진다. 유혈·반복 점멸·과한 흔들림 없음. 모션 줄이기 옵션을 지원한다.
 * 브랜드: 블록 완구 미학의 오리지널. 특정 완구사·제작사의 상표·캐릭터를 쓰지 않는다.
 * ========================================================================= */
(function (L) {
  'use strict';
  const C = L.COLORS;
  const M = L.Motion;
  const Cel = L.Cel;
  const E = M.Ease;
  const S = L.StorySet;
  const SHOTS = L.StoryScript.SHOTS;

  function Story(scene, opts) {
    const o = opts || {};
    this.scene = scene;
    this.reduceMotion = !!o.reduceMotion;
    this.time = 0;
    this.shotIndex = -1;
    this.shotStart = 0;
    this.caption = '';
    this.captionIndex = -1;
    this.finished = false;

    const rng = L.RNG.mulberry32(8686);   // 같은 씨앗 = 항상 같은 화면(스모크 재현성)
    this.duration = L.StoryScript.duration;

    // ----- 하늘 · 빛
    // 하늘·해는 카메라를 따라다니는 리그에 담는다 — 걸어가도 하늘이 밀리지 않는다
    this.skyRig = new THREE.Group();
    scene.add(this.skyRig);
    this.sky = Cel.skyDome(300);
    this.sky.setColors(C.cineNight, C.cineDawnHigh, C.cineDawnLow, C.cineDawnHaze);
    this.skyRig.add(this.sky.mesh);
    // 안개 색 = 지평선 하늘색. 멀어진 땅이 하늘로 녹아 들어가 경계선이 생기지 않는다.
    scene.fog = new THREE.Fog(C.cineDawnHaze, 130, 380);
    this.sun = Cel.sunDisc(11, C.cineSun);
    this.sun.position.set(46, 12, -262);
    this.skyRig.add(this.sun);
    this.lights = Cel.lightRig(scene, {});

    // ----- 세트
    S.ground(scene);
    this.city = S.skyline(scene, rng);
    this.gate = S.wall(scene);
    S.plainProps(scene, rng);
    this.hangar = S.hangar(scene);

    // ----- 86호기와 무장(칼은 필요한 컷에서만 보인다)
    this.mech = L.Mech86.build({ body: C.sandBlue, dark: C.darkBlue, trim: C.cineSteel });
    scene.add(this.mech);
    this.weapons = L.MechWeapons.attach(this.mech, scene, {});
    this.weapons.shoulder.visible = false;

    // ----- 파일럿과 시민들
    this.pilot = Cel.celify(L.minifig({
      torso: C.orange, legs: C.darkBlue, helmet: C.white, face: 'smile', name: '파일럿',
    }));
    this.pilot.scale.setScalar(0.5);    // 미니피그 키 ≈ 2.5 유닛 — 86호기(≈7)의 3분의 1
    Cel.outline(this.pilot, 0.02);
    scene.add(this.pilot);

    this.citizens = [];
    for (let i = 0; i < 7; i++) {
      const fig = Cel.celify(L.minifig(L.OUTFITS[i % L.OUTFITS.length]));
      fig.scale.setScalar(0.5);
      Cel.outline(fig, 0.02);
      fig.userData.seed = rng() * 6.3;
      fig.userData.lane = -18 + i * 6;
      scene.add(fig);
      this.citizens.push(fig);
    }

    // ----- 스크랩 기계
    this.scraps = [];
    for (let i = 0; i < 5; i++) {
      const s = S.scrapWalker(rng);
      s.visible = false;
      scene.add(s);
      this.scraps.push(s);
    }

    // ----- 입자
    this.burst = new S.BrickBurst(scene, this.reduceMotion ? 48 : 96);
    this.dust = new Cel.DustField(this.reduceMotion ? 40 : 120,
      { x: 0, y: 0.5, z: -30, w: 160, h: 26, d: 120 }, C.cineHaze, 0.7);
    scene.add(this.dust.points);
    this.horizonDust = new Cel.DustField(this.reduceMotion ? 30 : 90,
      { x: 0, y: 1, z: -180, w: 170, h: 26, d: 40 }, C.darkTan, 6.5);
    scene.add(this.horizonDust.points);

    // ----- 카메라 상태(스프링 + 손떨림)
    this.posSpring = new M.Spring3(2.6, 1);
    this.lookSpring = new M.Spring3(2.2, 1);
    this.handheld = new M.Noise1D(86);
    this.handheld2 = new M.Noise1D(4242);

    // ----- 스크래치 · 연기 상태
    this._p = new THREE.Vector3();
    this._l = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._fireTimes = [2.2, 4.6, 6.9, 9.2];
    this._fired = 0;
    this._pendingHit = -1;      // 명중 예정 시각(컷 로컬)
    this._pendingTarget = null;
    this._chaser = null;
    this._bladeSpent = false;
    this._limp = 0;
    this.reset();
  }

  Story.prototype.reset = function () {
    this.time = 0;
    this.shotIndex = -1;
    this.finished = false;
    this.caption = '';
    this.captionIndex = -1;
    this._fired = 0;
    this._pendingTarget = null;
    this._bladeSpent = false;
    this._limp = 0;
    this.burst.hideAll();
    this.sky.setColors(C.cineNight, C.cineDawnHigh, C.cineDawnLow, C.cineDawnHaze);
    if (this.scene.fog) this.scene.fog.color.setHex(C.cineDawnHaze);
    this.horizonDust.points.visible = true;
    this.dust.points.visible = true;
    this.sun.position.set(46, 12, -262);
    this.gate.open(0);
    this.weapons.shoulder.visible = false;
    L.MechWeapons.reset(this.weapons);
  };

  Story.prototype.shotAt = function (time) {
    let t = 0;
    for (let i = 0; i < SHOTS.length; i++) {
      if (time < t + SHOTS[i].dur) return { index: i, start: t };
      t += SHOTS[i].dur;
    }
    return { index: SHOTS.length - 1, start: t - SHOTS[SHOTS.length - 1].dur };
  };

  /** 컷이 바뀌는 순간: 공통 상태를 되돌리고 배우를 그 컷의 자리에 세운다 */
  Story.prototype._enterShot = function (index) {
    this.shotIndex = index;
    const shot = SHOTS[index];

    // 공통 되돌리기 — 컷마다 필요한 것만 stage 가 다시 켠다
    this.pilot.visible = false;
    this.weapons.shoulder.visible = false;
    this.hangar.lamps.forEach((l) => { l.visible = false; });
    this.hangar.inner.intensity = 0;
    this._fired = 0;
    this._pendingTarget = null;
    this._bladeSpent = false;
    this._limp = 0;
    this.burst.hideAll();      // 컷이 바뀌면 이전 장소의 브릭 파편은 지운다
    L.MechWeapons.reset(this.weapons);

    const stage = L.StoryActs.stage[shot.id];
    if (stage) stage(this);

    // 그림자 카메라는 좁다 — stage 가 따로 정하지 않았으면 기체 쪽을 비춘다
    if (shot.id !== 'hangar') {
      this.lights.key.target.position.set(this.mech.position.x, 0, this.mech.position.z);
      this.lights.key.position.set(this.mech.position.x - 30, 48, this.mech.position.z + 26);
      this.lights.key.target.updateMatrixWorld();
    }

    // 컷 직후 카메라가 미끄러져 들어오지 않게 스프링을 목표에 딱 붙인다
    this._evalCamera(shot, 0);
    this.posSpring.set(this._p.x, this._p.y, this._p.z);
    this.lookSpring.set(this._l.x, this._l.y, this._l.z);
  };

  /** 컷의 카메라 목표값을 _p(위치)·_l(주시점) 에 쓴다 */
  Story.prototype._evalCamera = function (shot, u) {
    const cam = shot.cam;
    if (shot.follow === 'mech') {
      // 트래킹 샷: 기체 옆을 나란히 달리며 조금씩 뒤로 빠진다
      const m = this.mech.position;
      const back = M.lerp(13, 22, E.inOutSine(u));
      const side = M.lerp(15, 10, E.inOutSine(u));
      this._p.set(m.x - back, M.lerp(3.0, 7.0, E.inOutCubic(u)), m.z + side);
      this._l.set(m.x + 4, 4.6, m.z - 0.5);
      return;
    }
    const k = E.inOutCubic(u);
    this._p.set(
      M.lerp(cam.from[0], cam.to[0], k),
      M.lerp(cam.from[1], cam.to[1], k),
      M.lerp(cam.from[2], cam.to[2], k)
    );
    this._l.set(
      M.lerp(cam.look[0], cam.lookTo[0], k),
      M.lerp(cam.look[1], cam.lookTo[1], k),
      M.lerp(cam.look[2], cam.lookTo[2], k)
    );
  };

  Story.prototype._updateCaption = function (shot, local) {
    let text = '';
    let index = -1;
    for (let i = 0; i < shot.captions.length; i++) {
      if (local >= shot.captions[i].at) { text = shot.captions[i].text; index = i; }
    }
    this.caption = text;
    this.captionIndex = index;
  };

  // ------------------------------------------------------------------ 프레임
  Story.prototype.update = function (dt, camera) {
    if (this.finished) return;
    this.time += dt;
    if (this.time >= this.duration) {
      this.time = this.duration;
      this.finished = true;
    }
    this.skyRig.position.copy(camera.position);
    const at = this.shotAt(this.time);
    const shot = SHOTS[at.index];
    if (at.index !== this.shotIndex) {
      this.shotStart = at.start;
      this._enterShot(at.index);
    }
    const local = this.time - at.start;
    const u = M.clamp01(local / shot.dur);

    const act = L.StoryActs.act[shot.id];
    if (act) act(this, local, dt);

    this.burst.update(dt);
    this.dust.update(dt, 0.4);
    this.horizonDust.update(dt, shot.id === 'horizon' ? 1.8 : 0.6);
    this._updateCaption(shot, local);

    // ----- 카메라: 목표 → 스프링(무게) → 손떨림(생명감)
    this._evalCamera(shot, u);
    this.posSpring.update(this._p.x, this._p.y, this._p.z, dt);
    this.lookSpring.update(this._l.x, this._l.y, this._l.z, dt);
    const shake = this.reduceMotion ? 0
      : (shot.id === 'clash' || shot.id === 'blade' || shot.id === 'breach') ? 0.26 : 0.12;
    const t = this.time;
    camera.position.set(
      this.posSpring.x.value + this.handheld.fbm(t * 0.9) * shake,
      this.posSpring.y.value + this.handheld.fbm(t * 0.7 + 40) * shake * 0.8,
      this.posSpring.z.value + this.handheld2.fbm(t * 0.8) * shake
    );
    this._l.set(this.lookSpring.x.value, this.lookSpring.y.value, this.lookSpring.z.value);
    camera.lookAt(this._l);
    const fov = M.lerp(shot.cam.fov || 40, shot.cam.fovTo || shot.cam.fov || 40, E.inOutSine(u));
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  Story.prototype.seek = function (time) {
    this.time = M.clamp(time, 0, this.duration);
    this.finished = false;
    this.shotIndex = -1;
  };

  Story.SHOTS = SHOTS;
  L.Story86 = Story;
})(window.LEGO = window.LEGO || {});
