'use strict';
/* Śrubka – stałe gry.
   Jednostki: piksel gry (px) i sekunda (s). Ekran ma 320×192 px gry,
   a przeglądarka powiększa go całkowitą liczbą pikseli urządzenia. */

const CFG = Object.freeze({
  TILE: 16,
  SCREEN_W: 320, SCREEN_H: 192,
  HUD_H: 16,
  VIEW_W: 320, VIEW_H: 176,          // pole gry pod paskiem stanu

  STEP: 1 / 60,                      // stały krok symulacji
  MAX_FRAME: 0.25,                   // tyle najwyżej doliczamy z jednej klatki

  // --- gracz ---
  P_W: 10, P_H: 13,                  // prostokąt kolizji
  P_SPR_X: -3, P_SPR_Y: -3,          // położenie sprite'a 16×16 względem prostokąta
  RUN_MAX: 90,
  ACC_GROUND: 900, DEC_GROUND: 1300,
  ACC_AIR: 650, DEC_AIR: 260,
  GRAVITY: 900, MAX_FALL: 260,
  JUMP_V: 280, JUMP_CUT: 0.45,       // puszczenie skoku w locie mnoży vy przez JUMP_CUT
  COYOTE: 0.08, JUMP_BUFFER: 0.12,   // „czas kojota” i bufor wciśnięcia skoku
  CLIMB_V: 64,
  JET_ACC: 1550, JET_MAX_UP: 130, JET_FUEL: 4.0,
  FUEL_CAN: 2.0,
  SHOT_V: 260, SHOT_COOLDOWN: 0.22, SHOT_MAX: 2, SHOT_RANGE: 230,
  INVULN: 1.6,
  LIVES: 3, MAX_LIVES: 9, EXTRA_LIFE_EVERY: 20000,
  DROP_THROUGH: 0.18,                // tyle czasu ignorujemy pomosty po zeskoku w dół

  // --- otoczenie i wrogowie ---
  CRAWLER_V: 28,
  DRONE_V: 40, DRONE_BOB: 4,
  TURRET_RANGE: 150, TURRET_COOLDOWN: 1.8, EBULLET_V: 120,
  PLATFORM_V: 32,
  LASER_PERIOD: 3.0, LASER_ON: 1.3, LASER_WARN: 0.45,
  FUEL_RESPAWN: 8,
  // strażnik (boss): budzi się, gdy gracz wejdzie na arenę; od połowy życia jest szybszy i strzela też wysoko
  BOSS: Object.freeze({
    HP: 24, WALK_V: 30, CHARGE_V: 150, ANGRY: 1.25,  // ANGRY mnoży prędkości od połowy życia
    WAKE_T: 1.2, WALK_T: 1.8, SHOT_GAP: 0.45, AIM_T: 0.7, STUN_T: 1.4,
  }),

  SCORE: Object.freeze({
    nut: 50, crystal: 100, chip: 250, gear: 500, key: 1000,
    crawler: 200, drone: 300, turret: 500, boss: 5000,
  }),
  LEVEL_BONUS: 1000,                 // × numer poziomu
  ALL_BONUS: 2000,                   // za zebranie wszystkich znajdziek
});
