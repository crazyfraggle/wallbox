import {
  BoxGeometry, BufferGeometry, Color, EdgesGeometry, HemisphereLight, IcosahedronGeometry,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PointLight, Scene, TorusGeometry, WebGLRenderer,
} from 'three';
import type { Eye, Geometry } from '../types';
import { applyView } from './projection';

export class DisplayScene {
  readonly renderer = new WebGLRenderer({ antialias: true });
  private scene = new Scene();
  private camera = new PerspectiveCamera();

  constructor(container: HTMLElement) {
    this.renderer.setClearColor('#0c111a');
    this.renderer.domElement.setAttribute('aria-label', 'Head-coupled 3D scene');
    container.append(this.renderer.domElement);
  }

  configure(geometry: Geometry, protrusion: boolean): void {
    this.disposeScene();
    this.scene = new Scene();
    this.scene.background = new Color('#0c111a');
    const { width: w, height: h } = geometry;
    const depth = Math.min(w, h) * 1.1;
    this.scene.add(new HemisphereLight('#dcefff', '#173046', 2));
    const light = new PointLight('#7cddff', 3);
    light.position.set(-w / 3, h / 3, 0.2);
    this.scene.add(light);
    const box = (width: number, height: number, length: number, x: number, y: number, z: number, color: string) => {
      const mesh = new Mesh(new BoxGeometry(width, height, length), new MeshStandardMaterial({ color, roughness: 0.65 }));
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      return mesh;
    };
    box(w, h, 0.004, 0, 0, -depth, '#162438');
    box(0.004, h, depth, -w / 2, 0, -depth / 2, '#22324a');
    box(0.004, h, depth, w / 2, 0, -depth / 2, '#22324a');
    box(w, 0.004, depth, 0, -h / 2, -depth / 2, '#263b51');
    box(w, 0.004, depth, 0, h / 2, -depth / 2, '#263b51');
    for (let i = 0; i <= 4; i++) {
      const z = -depth * i / 4;
      const edges = new LineSegments(new EdgesGeometry(new BoxGeometry(w * 0.98, h * 0.98, 0.001)), new LineBasicMaterial({ color: '#3c7890' }));
      edges.position.z = z;
      this.scene.add(edges);
    }
    const object = new Mesh(
      new IcosahedronGeometry(h * 0.19, 0),
      new MeshStandardMaterial({ color: '#ffb86b', metalness: 0.35, roughness: 0.3 }),
    );
    object.position.set(-w * 0.09, 0, -depth * 0.5);
    object.rotation.set(0.3, 0.4, 0.1);
    this.scene.add(object);
    box(0.001, h * 0.31, 0.001, object.position.x, h * 0.345, object.position.z, '#b4c4d6');
    const ring = new Mesh(
      new TorusGeometry(h * 0.10, h * 0.022, 12, 48),
      new MeshStandardMaterial({ color: '#71e5d0', metalness: 0.5, roughness: 0.25 }),
    );
    ring.position.set(w * 0.18, -h * 0.05, protrusion ? h * 0.10 : -depth * 0.72);
    ring.rotation.set(0.5, 0.5, 0);
    this.scene.add(ring);
  }

  render(geometry: Geometry, eye: Eye): void {
    const { clientWidth: width, clientHeight: height } = this.renderer.domElement.parentElement!;
    const ratio = Math.min(window.devicePixelRatio, 2);
    if (this.renderer.domElement.width !== Math.floor(width * ratio)
      || this.renderer.domElement.height !== Math.floor(height * ratio)) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(width, height, false);
    }
    applyView(this.camera, geometry.width, geometry.height, eye);
    this.renderer.render(this.scene, this.camera);
  }

  private disposeScene(): void {
    this.scene.traverse((node) => {
      if (node instanceof Mesh || node instanceof LineSegments) {
        if (node.geometry instanceof BufferGeometry) node.geometry.dispose();
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }

  dispose(): void {
    this.disposeScene();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
