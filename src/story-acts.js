/* =========================================================================
 * story-acts.js — 컷마다 "누가 어디서 무엇을 하는가"
 *
 *   stage[id](story)            컷이 시작될 때 배우를 자리에 세운다(한 번)
 *   act[id](story, local, dt)   그 컷이 도는 동안 매 프레임 움직인다
 *
 * 카메라·자막·시간은 story86.js 가, 대본은 story-script.js 가 들고 있다.
 * 여기서는 배우만 다룬다. 프레임마다 새 객체를 만들지 않는다.
 * ========================================================================= */
(function (L) {
  'use strict';
  const M = L.Motion;
  const E = M.Ease;
  const S = L.StorySet;
  const W = L.MechWeapons;

  const HANGAR_POS = { x: -45.5, z: 12 };
  const GATE_Z = -120;

  // ------------------------------------------------------------------ 도구
  function hideScraps(story) {
    for (let i = 0; i < story.scraps.length; i++) {
      story.scraps[i].visible = false;
      story.scraps[i].userData.speed = 0;
    }
  }

  /** 앞에서부터 n 대를 세우고 나머지는 감춘다. place(scrap, i) 가 자리를 정한다. */
  function useScraps(story, n, place) {
    for (let i = 0; i < story.scraps.length; i++) {
      const s = story.scraps[i];
      s.visible = i < n;
      s.scale.setScalar(1);
      if (i < n) place(s, i);
    }
  }

  /** 기계 한 대의 다리·몸통 흔들림. 걷는 중이면 크게, 서 있으면 작게. */
  function shuffle(scrap, t, moving) {
    const legs = scrap.userData.legs;
    const gait = moving ? 5.0 : 1.6;
    const amp = moving ? 0.34 : 0.12;
    for (let n = 0; n < legs.length; n++) {
      legs[n].group.rotation.x = legs[n].base + Math.sin(t * gait + legs[n].phase * 6.3) * amp;
    }
    scrap.position.y = Math.abs(Math.sin(t * gait + scrap.userData.bobSeed)) * (moving ? 0.24 : 0.08);
  }

  function citizensInPlaza(story, on) {
    for (let i = 0; i < story.citizens.length; i++) {
      const fig = story.citizens[i];
      fig.visible = on;
      fig.position.set(fig.userData.lane * 0.8, 0, -2 + (i % 3) * 5);
      fig.rotation.y = i % 2 ? 0.6 : -0.9;
    }
  }

  function mechInHangar(story) {
    story.mech.position.set(HANGAR_POS.x, 0, HANGAR_POS.z);
    story.mech.rotation.y = Math.PI * 0.5;
  }

  /** 그림자 카메라(키 라이트)를 주인공 근처로 옮긴다 — 범위가 좁아서 따라다녀야 한다 */
  function lightOn(story, x, z) {
    const key = story.lights.key;
    key.position.set(x - 30, 48, z + 26);
    key.target.position.set(x, 0, z);
    key.target.updateMatrixWorld();
  }

  // ------------------------------------------------------------------ 배치
  const stage = {
    dawn(story) {
      mechInHangar(story);
      citizensInPlaza(story, true);
      hideScraps(story);
      story.gate.open(0);
    },
    plaza(story) {
      mechInHangar(story);
      citizensInPlaza(story, true);
      hideScraps(story);
      for (let i = 0; i < story.citizens.length; i++) {
        const fig = story.citizens[i];
        fig.position.set(-22 + i * 7, 0, -4 + (i % 3) * 7);
        fig.rotation.y = i % 2 ? Math.PI * 0.5 : -Math.PI * 0.5;
      }
    },
    horizon(story) {
      mechInHangar(story);
      citizensInPlaza(story, false);
      useScraps(story, 5, (s, i) => {
        s.position.set(-42 + i * 20, 0, -182 - (i % 2) * 9);
        s.rotation.y = 0;
      });
      story.gate.open(0);
    },
    hangar(story) {
      mechInHangar(story);
      citizensInPlaza(story, false);
      hideScraps(story);
      story.pilot.visible = true;
      story.pilot.position.set(-33, 0, 22);
      story.pilot.rotation.y = Math.PI * 0.75;
      story.hangar.lamps.forEach((l) => { l.visible = false; });
      story.hangar.inner.intensity = 0;
      lightOn(story, story.hangar.group.position.x, story.hangar.group.position.z);
    },
    gate(story) {
      story.mech.position.set(0, 0, GATE_Z + 8);
      story.mech.rotation.y = 0;              // 앞(-Z) = 벌판 쪽
      citizensInPlaza(story, false);
      hideScraps(story);
      story.gate.open(0);
      lightOn(story, 0, GATE_Z - 6);
    },
    march(story) {
      story.mech.position.set(-34, 0, -150);
      story.mech.rotation.y = -Math.PI * 0.5;  // 앞(-Z)이 +X 를 향하게
      hideScraps(story);
      story.gate.open(0);
    },
    contact(story) {
      story.mech.position.set(6, 0, -150);
      story.mech.rotation.y = 0;
      useScraps(story, 5, (s, i) => {
        s.position.set(-16 + i * 9, 0, -198 - (i % 3) * 7);
        s.rotation.y = Math.PI;
      });
    },
    clash(story) {
      story.mech.position.set(0, 0, -150);
      story.mech.rotation.y = 0;
      useScraps(story, 5, (s, i) => {
        s.position.set(-15 + i * 8, 0, -172 - (i % 3) * 8);
        s.rotation.y = Math.PI;
      });
      story._fired = 0;
      story._pendingTarget = null;
    },
    breach(story) {
      story.mech.position.set(0, 0, -152);
      story.mech.rotation.y = 0;
      // 두 대만 남았다: 한 대는 정면, 한 대(추격자)는 옆으로 빠져 성문으로 달린다
      useScraps(story, 2, (s, i) => {
        if (i === 0) s.position.set(19, 0, -160);
        else s.position.set(-9, 0, -176);
        s.rotation.y = Math.PI;
      });
      story._chaser = story.scraps[0];
    },
    blade(story) {
      story.mech.position.set(0.5, 0, -144);
      story.mech.rotation.y = Math.PI;         // 앞(-Z)이 +Z(성문 쪽)를 향하게
      useScraps(story, 1, (s) => {
        s.position.set(1.5, 0, -131);
        s.rotation.y = Math.PI;
      });
      story._chaser = story.scraps[0];
      story._bladeSpent = false;
      story.weapons.shoulder.visible = true;
      W.reset(story.weapons);
      story.gate.open(0.35);
      lightOn(story, 0, -138);
    },
    limp(story) {
      story.mech.position.set(-5, 0, -142);
      story.mech.rotation.y = Math.PI;         // 성문 쪽으로 돌아온다
      story.weapons.shoulder.visible = true;
      useScraps(story, 1, (s) => {
        s.position.set(9, 0, -178);
        s.rotation.y = Math.PI;
      });
      story.gate.open(0.55);
      lightOn(story, 0, -136);
    },
    last(story) {
      story.mech.position.set(0, 0, -140);
      story.mech.rotation.y = 0;               // 다시 벌판 쪽을 본다
      useScraps(story, 1, (s) => {
        s.position.set(2, 0, -172);
        s.rotation.y = Math.PI;
      });
      story.gate.open(0.55);
      story._fired = 0;
      story._pendingTarget = null;
      lightOn(story, 0, -140);
    },
    sunrise(story) {
      story.mech.position.set(0, 0, 6);
      story.mech.rotation.y = Math.PI;         // 광장(=카메라) 쪽을 본다
      story.weapons.shoulder.visible = false;
      hideScraps(story);
      story.gate.open(0);
      citizensInPlaza(story, true);
      for (let i = 0; i < story.citizens.length; i++) {
        const fig = story.citizens[i];
        fig.position.set(fig.userData.lane, 0, -26 - (i % 3) * 6);
        fig.rotation.y = 0;
      }
      lightOn(story, 0, 0);
    },
  };

  // ------------------------------------------------------------------ 연기
  const act = {
    dawn(story, local, dt) {
      for (let i = 0; i < story.citizens.length; i++) {
        S.idleCycle(story.citizens[i], local, story.citizens[i].userData.seed);
      }
      L.Mech86.update(story.mech, dt, { speed: 0, crouch: 0.4 });
    },

    plaza(story, local, dt) {
      // 앞의 넷은 광장을 가로질러 걷고, 뒤의 셋은 서서 이야기한다
      for (let i = 0; i < story.citizens.length; i++) {
        const fig = story.citizens[i];
        if (i < 4) {
          const dir = i % 2 ? 1 : -1;
          fig.position.x += dir * 2.2 * dt;
          fig.rotation.y = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          if (fig.position.x > 26) fig.position.x = -26;
          if (fig.position.x < -26) fig.position.x = 26;
          L.animateWalk(fig, (local + i) * 5.2, 0.8);
        } else {
          S.idleCycle(fig, local, fig.userData.seed);
        }
      }
      L.Mech86.update(story.mech, dt, { speed: 0, crouch: 0.4 });
    },

    horizon(story, local, dt) {
      for (let i = 0; i < story.scraps.length; i++) {
        const s = story.scraps[i];
        if (!s.visible) continue;
        s.position.z += 1.1 * dt;
        shuffle(s, local, true);
      }
      L.Mech86.update(story.mech, dt, { speed: 0, crouch: 0.4 });
    },

    hangar(story, local, dt) {
      const pilot = story.pilot;
      const runEnd = 4.4;
      if (local < runEnd) {
        // 격납고 바닥을 달려 사다리까지. 도착 직전에 속도를 줄인다.
        const u = E.outQuad(M.clamp01(local / runEnd));
        pilot.position.set(M.lerp(-33, -43.3, u), 0, M.lerp(22, 16.4, u));
        pilot.rotation.y = M.dampAngle(pilot.rotation.y, Math.PI * 0.72, 6, dt);
        const speed = 1 - E.inQuad(M.clamp01((local - runEnd * 0.7) / (runEnd * 0.3)));
        S.runCycle(pilot, local * 13, 0.55 + speed * 0.45);
      } else if (local < 8.6) {
        // 사다리를 오른다 — 손발이 번갈아, 높이는 일정하게
        const u = M.clamp01((local - runEnd) / 4.2);
        pilot.position.set(-43.4, E.inOutSine(u) * 6.1, 16.1);
        pilot.rotation.y = Math.PI;
        S.climbCycle(pilot, local * 8);
      } else {
        // 조종석에 들어가 앉는다
        const u = M.clamp01((local - 8.6) / 1.1);
        pilot.position.set(M.lerp(-43.4, -45.4, u), M.lerp(6.1, 6.4, u), M.lerp(16.1, 12.6, u));
        pilot.rotation.y = M.lerp(Math.PI, Math.PI * 0.5, u);
        S.idleCycle(pilot, local, 0);
        pilot.visible = u < 0.92;
      }
      // 천장등이 순서대로 켜진다(점멸 아님 — 한 번씩만 켜진다)
      let lit = 0;
      for (let i = 0; i < story.hangar.lamps.length; i++) {
        const on = local > 0.4 + i * 0.55;
        story.hangar.lamps[i].visible = on;
        if (on) lit++;
      }
      story.hangar.inner.intensity = M.damp(story.hangar.inner.intensity, lit * 0.75, 3.5, dt);
      L.Mech86.update(story.mech, dt, {
        speed: 0, turretYaw: Math.sin(local * 0.4) * 0.12, crouch: local < 11 ? 0.22 : 0,
      });
    },

    gate(story, local, dt) {
      // 문이 먼저 열리고, 다 열릴 즈음 86호기가 걸어 나간다
      story.gate.open(E.inOutCubic(M.clamp01(local / 3.4)));
      const speed = 4.4 * E.outCubic(M.clamp01((local - 2.6) / 2.2));
      story.mech.position.z -= speed * dt;
      lightOn(story, 0, story.mech.position.z - 6);
      L.Mech86.update(story.mech, dt, { speed, stride: 3.2, turretYaw: Math.sin(local * 0.5) * 0.1 });
    },

    march(story, local, dt) {
      const dur = L.StoryScript.SHOTS.find((s) => s.id === 'march').dur;
      // 출발은 천천히, 중간은 일정하게, 끝에서 다시 줄인다 — 무게가 느껴지는 가감속
      const speedCurve = Math.min(E.outCubic(M.clamp01(local / 3.2)), E.outCubic(M.clamp01((dur - local) / 2.6)));
      const speed = 5.4 * speedCurve;
      story.mech.position.x += speed * dt;
      lightOn(story, story.mech.position.x, story.mech.position.z);
      L.Mech86.update(story.mech, dt, {
        speed, stride: 3.2,
        turretYaw: Math.sin(local * 0.55) * 0.3,
        bank: Math.sin(local * 0.7) * 0.008,
      });
    },

    contact(story, local, dt) {
      let aim = null;
      for (let i = 0; i < story.scraps.length; i++) {
        const s = story.scraps[i];
        if (!s.visible) continue;
        s.position.z += 2.8 * dt;
        shuffle(s, local, true);
        if (!aim || s.position.z > aim.position.z) aim = s;
      }
      const yaw = aim ? Math.atan2(aim.position.x - story.mech.position.x,
        -(aim.position.z - story.mech.position.z)) : 0;
      // 포탑은 늦게 돌아간다 — 무거운 것은 즉시 조준하지 않는다
      L.Mech86.update(story.mech, dt, { speed: 0, turretYaw: M.clamp(yaw, -0.8, 0.8), crouch: 0.06 });
    },

    clash(story, local, dt) {
      let aim = null;
      for (let i = 0; i < story.scraps.length; i++) {
        const s = story.scraps[i];
        if (!s.visible) continue;
        s.position.z += 2.4 * dt;
        shuffle(s, local, true);
        if (!aim || s.position.z > aim.position.z) aim = s;
      }
      // 정해진 시각에 한 발씩. 맞은 기계는 브릭이 되어 흩어진다.
      while (story._fired < story._fireTimes.length && local >= story._fireTimes[story._fired]) {
        L.Mech86.fire(story.mech, story._fired % 2, story._muzzle);
        story._pendingTarget = aim;
        story._pendingHit = local + 0.22;        // 스터드가 날아가 닿는 시간
        story._fired++;
      }
      if (story._pendingTarget && local >= story._pendingHit) {
        const t = story._pendingTarget;
        story.burst.pop(t.position.x, 2.8, t.position.z, story.reduceMotion ? 9 : 18, 7);
        t.visible = false;
        story._pendingTarget = null;
      }
      const yaw = aim ? Math.atan2(aim.position.x - story.mech.position.x,
        -(aim.position.z - story.mech.position.z)) : 0;
      L.Mech86.update(story.mech, dt, { speed: 0, turretYaw: yaw, crouch: 0.1 });
    },

    breach(story, local, dt) {
      const chaser = story._chaser;
      // 추격자는 성문을 향해 곧장 달린다
      chaser.position.z += 6.2 * dt;
      chaser.position.x = M.damp(chaser.position.x, 2, 0.7, dt);
      chaser.rotation.y = 0;
      shuffle(chaser, local, true);
      // 남은 한 대는 여전히 정면에서 다가온다
      const other = story.scraps[1];
      if (other.visible) {
        other.position.z += 2.2 * dt;
        shuffle(other, local, true);
      }
      // 86호기는 추격자 쪽으로 몸을 돌리고 뒤를 쫓기 시작한다
      const yaw = Math.atan2(chaser.position.x - story.mech.position.x,
        -(chaser.position.z - story.mech.position.z));
      story.mech.rotation.y = M.dampAngle(story.mech.rotation.y, yaw, 2.2, dt);
      const speed = 5.2 * E.outCubic(M.clamp01((local - 6.5) / 2.5));
      story.mech.position.x += -Math.sin(story.mech.rotation.y) * speed * dt;
      story.mech.position.z += -Math.cos(story.mech.rotation.y) * speed * dt;
      lightOn(story, story.mech.position.x, story.mech.position.z);
      L.Mech86.update(story.mech, dt, { speed, stride: 3.2, turretYaw: 0 });
    },

    blade(story, local, dt) {
      const chaser = story._chaser;
      if (chaser.visible) {
        chaser.position.z += 1.4 * dt;          // 성문 앞에서 머뭇거린다
        shuffle(chaser, local, true);
      }
      // 0~3.2초: 따라붙는다
      const speed = 5.0 * (1 - E.inOutCubic(M.clamp01((local - 2.4) / 1.4)));
      story.mech.position.z += speed * dt;      // 앞(-Z)이 +Z 를 향한 상태
      // 3.8초에 칼을 뽑아 내려친다
      if (local >= 3.8) W.startSwing(story.weapons);
      if (!story._bladeSpent && W.swingHits(story.weapons)) {
        story._bladeSpent = true;
        story.burst.pop(chaser.position.x, 3.0, chaser.position.z, story.reduceMotion ? 12 : 24, 8);
        chaser.visible = false;
      }
      W.update(story.weapons, dt);
      lightOn(story, story.mech.position.x, story.mech.position.z);
      // 벤 직후 앞다리가 상한다 — 다음 컷의 절뚝임은 여기서 시작된다
      const limp = M.clamp01((local - 6.6) / 1.6);
      story._limp = limp;
      L.Mech86.update(story.mech, dt, { speed, stride: 3.2, limp, turretYaw: 0 });
    },

    limp(story, local, dt) {
      // 절뚝이며 성문 앞으로 돌아온다 — 느리고, 한 박자씩 주저앉는다
      const speed = 2.6 * E.outCubic(M.clamp01(local / 2.0)) * (1 - E.inQuad(M.clamp01((local - 9) / 3)));
      story.mech.position.z += speed * dt;
      story._limp = 1;
      const last = story.scraps[0];
      if (last.visible) {
        last.position.z += 3.4 * dt;            // 마지막 한 대가 따라붙는다
        shuffle(last, local, true);
      }
      W.update(story.weapons, dt);
      lightOn(story, story.mech.position.x, story.mech.position.z);
      L.Mech86.update(story.mech, dt, { speed, stride: 3.0, limp: 1, turretYaw: 0 });
    },

    last(story, local, dt) {
      const target = story.scraps[0];
      if (target.visible) {
        target.position.z += 3.0 * dt;
        shuffle(target, local, true);
      }
      // 무릎을 접고(0~3초) 조준한 다음 두 발
      const kneel = E.outBack(M.clamp01(local / 3.0)) * 0.5;
      while (story._fired < 2 && local >= 4.4 + story._fired * 2.0) {
        L.Mech86.fire(story.mech, story._fired % 2, story._muzzle);
        story._pendingTarget = target.visible ? target : null;
        story._pendingHit = local + 0.22;
        story._fired++;
      }
      if (story._pendingTarget && local >= story._pendingHit) {
        const t = story._pendingTarget;
        story.burst.pop(t.position.x, 2.8, t.position.z, story.reduceMotion ? 12 : 22, 8);
        t.visible = false;
        story._pendingTarget = null;
      }
      // 마지막으로 문이 닫힌다
      story.gate.open(0.55 * (1 - E.inOutCubic(M.clamp01((local - 8.6) / 3.4))));
      const yaw = target.visible ? Math.atan2(target.position.x - story.mech.position.x,
        -(target.position.z - story.mech.position.z)) : 0;
      W.update(story.weapons, dt);
      L.Mech86.update(story.mech, dt, {
        speed: 0, crouch: M.clamp01(kneel), turretYaw: yaw, limp: 0.6,
      });
    },

    sunrise(story, local, dt) {
      // 해가 벽을 넘어 올라오고 하늘이 밝아진다
      const u = M.clamp01(local / 11);
      story.sun.position.y = M.lerp(12, 66, E.outCubic(u));
      story.lights.key.intensity = M.lerp(1.1, 1.9, u);
      story.lights.rim.intensity = M.lerp(1.6, 0.9, u);
      // 무릎을 접고 앉는다 — 마지막에 살짝 되돌아오는 오버슛이 무게를 준다
      const kneel = E.outBack(M.clamp01((local - 1.4) / 3.4));
      L.Mech86.update(story.mech, dt, { speed: 0, crouch: M.clamp01(kneel) * 0.62, turretYaw: 0 });
      // 시민들이 광장으로 걸어 들어온다
      for (let i = 0; i < story.citizens.length; i++) {
        const fig = story.citizens[i];
        const delay = i * 0.55;
        const w = M.clamp01((local - 2.2 - delay) / 7);
        fig.position.z = M.lerp(-26 - (i % 3) * 6, 10 + (i % 3) * 5, E.inOutSine(w));
        if (w > 0 && w < 1) L.animateWalk(fig, (local - delay) * 5.6, 0.8);
        else S.idleCycle(fig, local, fig.userData.seed);
      }
    },
  };

  L.StoryActs = { stage, act };
})(window.LEGO = window.LEGO || {});
