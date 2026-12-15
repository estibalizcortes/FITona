import { V3 } from '../../fiona-film/gl';
import { Pose } from '../../fiona-film/fiona-3d';

/** Luz y ambiente de un momento del día. */
export interface Look {
  zen: V3; hor: V3; low: V3; glow: V3; key: V3; keyC: V3; amb: V3; gnd: V3; cl: V3; cs: V3;
  fog: number; night: number; cirrus: number; bloom: number; dof: number; vig: number; shafts: number; dusk: number;
}
export interface Light { p: V3; r: number; c: V3 }
/** Todo lo que el escenario necesita para pintar un instante de la película. */
export interface Frame {
  time: number; cam: { p: V3; t: V3; roll: number; lens: number }; pose: Pose; look: Look;
  fade: number; flash: number; speed: number; focus: V3; shadow: number; lights: Light[]; sprites: number[];
}
