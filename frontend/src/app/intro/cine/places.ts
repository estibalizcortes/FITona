import { V3 } from '../../fiona-film/gl';

/** Edificios singulares: origen en el centro de su fachada y giro. En local, +z sale de la fachada (hacia la calle). */
export interface Place { x: number; z: number; yaw: number }
export const HOME: Place = { x: 28, z: 38, yaw: 0 };
export const OFFICE: Place = { x: 182, z: -28, yaw: -Math.PI / 2 };
export const GYM: Place = { x: 84, z: -125, yaw: 0 };
export const SPA: Place = { x: -28, z: -128, yaw: 0 };
export const BANK: Place = { x: -124, z: -28, yaw: Math.PI / 2 };

export const toW = (p: Place, l: V3): V3 => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + c * l[0] + s * l[2], l[1], p.z - s * l[0] + c * l[2]]; };
