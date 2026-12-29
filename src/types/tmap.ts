// 仅声明当前用到的腾讯地图 GL JS 接口，避免 SDK 的动态对象扩散到表单和列表。
export interface Point { lat: number; lng: number }

interface LatLng {
  getLat(): number;
  getLng(): number;
}

interface Bounds {
  extend(position: LatLng): void;
}

export interface TencentMap {
  getCenter(): LatLng;
  setCenter(position: LatLng): void;
  setZoom(zoom: number): void;
  fitBounds(bounds: Bounds, options: { padding: number }): void;
  on(name: "click", listener: (event: { latLng: LatLng; poi?: unknown }) => void): void;
  destroy(): void;
}

interface Geometry {
  id: string;
  styleId: string;
  position: LatLng;
  properties?: { title: string };
}

export interface MarkerLayer {
  setGeometries(items: Geometry[]): void;
  on(name: "click", listener: (event: { geometry: Geometry }) => void): void;
  destroy?(): void;
}

export interface TencentSDK {
  LatLng: new (lat: number, lng: number) => LatLng;
  LatLngBounds: new () => Bounds;
  Map: new (container: HTMLElement, options: { center: LatLng; zoom: number }) => TencentMap;
  MarkerStyle: new (style: {
    width: number;
    height: number;
    src?: string;
    anchor?: { x: number; y: number };
  }) => object;
  MultiMarker: new (options: {
    map: TencentMap;
    styles: Record<string, object>;
    geometries: Geometry[];
  }) => MarkerLayer;
}
