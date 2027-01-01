/**
 * Kart – what a player set up on this phone: their kart (garage.tsx), whether the race shows the
 * speedometer and whether a button brakes instead of the stick. Kept in localStorage, so the next race and the next party start with it.
 */
import { cleanCar, type Car } from '/shared/games/kart.js';

const CAR = 'kart.car';
const SPEEDO = 'kart.speedo';
const BRAKE = 'kart.brakeButton';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode */
  }
};

/** The kart of last time (null: never set up here). */
export function loadCar(): Car | null {
  try {
    const raw = JSON.parse(read(CAR) || 'null');
    return raw && cleanCar(raw, 'free');
  } catch {
    return null;
  }
}
export const saveCar = (car: Car) => write(CAR, JSON.stringify(car));

export const loadSpeedo = () => read(SPEEDO) !== 'off';
export const saveSpeedo = (on: boolean) => write(SPEEDO, on ? 'on' : 'off');

/** Touch steering: a button brakes, the stick only accelerates (default: the stick does both). */
export const loadBrakeButton = () => read(BRAKE) === 'on';
export const saveBrakeButton = (on: boolean) => write(BRAKE, on ? 'on' : 'off');
