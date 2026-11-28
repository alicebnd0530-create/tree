import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  Firestore,
} from 'firebase/firestore';
import {
  Camera,
  CameraOff,
  Sparkles as SparklesIcon,
  TreePine,
  RotateCcw,
  Cpu,
  AlertCircle,
  Loader2,
  Eye,
  MailPlus,
  ImagePlus,
  X,
  Check,
  Gift,
  Music,
  Play,
  Pause,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  Move,
  Globe
} from 'lucide-react';

// ============================================================================
// 1. 類型定義與常數配置 (Types & Constants)
// ============================================================================

type TreeMode = 'TREE' | 'EXPLODE';

type GestureType = 'NONE' | 'PINCH_GRAB' | 'OPEN_HAND';

type CardThemeColor = 'GOLD' | 'SILVER' | 'BLUE' | 'PINK';

interface GreetingCardData {
  id: string;
  color: CardThemeColor;
  message: string;
  imageUrl: string | null;
  author?: string;
  createdAt: number;
  // 3D 空間座標參數
  treePos: [number, number, number];
  explodePos: [number, number, number];
  yaw: number;
  phase: number;
}

interface CardThemeConfig {
  id: CardThemeColor;
  label: string;
  frameHex: string;
  frameDarkHex: string;
  paperHex: string;
  textHex: string;
  accentHex: string;
  swatchGradient: string;
}

const CARD_THEMES: Record<CardThemeColor, CardThemeConfig> = {
  GOLD: {
    id: 'GOLD',
    label: '香檳金色',
    frameHex: '#F3D078',
    frameDarkHex: '#B8860B',
    paperHex: '#FFFDF7',
    textHex: '#4A3511',
    accentHex: '#D4AF37',
    swatchGradient: 'linear-gradient(135deg, #FCE38A 0%, #D4AF37 50%, #9E7B1C 100%)',
  },
  SILVER: {
    id: 'SILVER',
    label: '星辰銀色',
    frameHex: '#E5E9F0',
    frameDarkHex: '#8E99A8',
    paperHex: '#F8FAFC',
    textHex: '#1E293B',
    accentHex: '#94A3B8',
    swatchGradient: 'linear-gradient(135deg, #FFFFFF 0%, #CBD5E1 50%, #64748B 100%)',
  },
  BLUE: {
    id: 'BLUE',
    label: '冰晶藍色',
    frameHex: '#BDDEEE',
    frameDarkHex: '#5B9BD5',
    paperHex: '#F4FAFF',
    textHex: '#163A5F',
    accentHex: '#7CC4FA',
    swatchGradient: 'linear-gradient(135deg, #E0F2FE 0%, #BDDEEE 50%, #3B82F6 100%)',
  },
  PINK: {
    id: 'PINK',
    label: '櫻花粉色',
    frameHex: '#F8C5D1',
    frameDarkHex: '#DB7093',
    paperHex: '#FFF5F8',
    textHex: '#5C1D35',
    accentHex: '#F472B6',
    swatchGradient: 'linear-gradient(135deg, #FCE7F3 0%, #F8C5D1 50%, #EC4899 100%)',
  },
};

const DEFAULT_WELCOME_CARDS: GreetingCardData[] = (() => {
  const t0 = computeCardHangTransform(0);
  const t1 = computeCardHangTransform(1);
  return [
    {
      id: 'welcome-card-1',
      color: 'GOLD',
      message: '願這棵門門聖誕樹為你帶來一整年的閃耀與好運！點擊下方「掛上賀卡」留下你的祝福吧 ✨',
      imageUrl: null,
      author: 'Aetheria Studio',
      createdAt: 1700000000000,
      treePos: t0.treePos,
      explodePos: t0.explodePos,
      yaw: t0.yaw,
      phase: 0.4,
    },
    {
      id: 'welcome-card-2',
      color: 'PINK',
      message: 'Merry Christmas! 願每一個冬夜都有bnd的星光陪伴 💖',
      imageUrl: null,
      author: 'Snowflake',
      createdAt: 1700000001000,
      treePos: t1.treePos,
      explodePos: t1.explodePos,
      yaw: t1.yaw,
      phase: 2.1,
    },
  ];
})();

interface BGMTrack {
  id: string;
  title: string;
  artist: string;
}

// 單曲背景音樂配置：BOYNEXTDOOR - 123-78 (Carol Ver.)
const BGM_TRACK: BGMTrack = {
  id: 'track-1',
  title: '123-78 (Carol Ver.)',
  artist: 'BOYNEXTDOOR',
};

interface HandTrackingState {
  isActive: boolean;
  isLoading: boolean;
  error: string | null;
  gesture: GestureType;
  cursorX: number; // 0 ~ 1 (螢幕比例)
  cursorY: number; // 0 ~ 1 (螢幕比例)
  handDetected: boolean;
}

interface InstanceTransformData {
  treePos: THREE.Vector3;
  explodePos: THREE.Vector3;
  treeRot: THREE.Euler;
  explodeRot: THREE.Euler;
  scale: number;
  phase: number;
  speed: number;
  ribbonRatio?: number;
}

const COUNTS = {
  FOLIAGE: 5200,       // 八面體樹葉
  ORNAMENTS_CUBE: 600, // 鏡面立方體裝飾
  ORNAMENTS_ICO: 600,  // 寶石二十面體裝飾
  RIBBON: 1150,        // 白色發光四面體螺旋絲帶
};
// 總計：5200 + 600 + 600 + 1150 = 7,550 個實體 3D 幾何體

const COLORS = {
  BG: '#050103',
  PASTEL_BLUE: '#BDDEEE',
  PASTEL_PINK: '#F8C5D1',
  DEEP_ROSE: '#F49AC2',
  ICE_CYAN: '#A5E3FF',
  PURE_WHITE: '#FFFFFF',
  LAVENDER_LIGHT: '#E8C5FF',
  LAVENDER_DEEP: '#C084FC',
};

// MediaPipe 手部骨架連線定義
const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // 拇指
  [0, 5], [5, 6], [6, 7], [7, 8],       // 食指
  [5, 9], [9, 10], [10, 11], [11, 12],  // 中指
  [9, 13], [13, 14], [14, 15], [15, 16],// 無名指
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20] // 小指與掌緣
];

// ============================================================================
// 2. 輔助數學工具函數 (Math & Geometry Generators)
// ============================================================================

/**
 * 產生球殼與星雲分佈的隨機爆發座標
 */
function generateExplodePosition(minRadius: number, maxRadius: number): THREE.Vector3 {
  const u = Math.random();
  const v = Math.random();
  const theta = u * 2.0 * Math.PI;
  const phi = Math.acos(2.0 * v - 1.0);
  const r = minRadius + Math.pow(Math.random(), 0.72) * (maxRadius - minRadius);

  const sinPhi = Math.sin(phi);
  return new THREE.Vector3(
    r * sinPhi * Math.cos(theta),
    r * sinPhi * Math.sin(theta) * 0.78 + 0.5,
    r * Math.cos(phi)
  );
}

/**
 * 建立發光柔和圓點紋理 (用於背景懸浮微光粒子)
 */
function createGlowDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.75)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * 將訪客上傳的照片與留言繪製為高解析度聖誕賀卡 Canvas 貼圖 (上方照片 + 下方留言區)
 */
async function buildCardFrontTexture(card: GreetingCardData): Promise<THREE.CanvasTexture> {
  const width = 512;
  const height = 680;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const theme = CARD_THEMES[card.color];

  // 1. 金屬外框底色漸層
  const borderGrad = ctx.createLinearGradient(0, 0, width, height);
  borderGrad.addColorStop(0, theme.frameHex);
  borderGrad.addColorStop(0.5, '#FFFFFF');
  borderGrad.addColorStop(1, theme.frameDarkHex);
  ctx.fillStyle = borderGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. 內層賀卡紙張背景
  const pad = 26;
  ctx.fillStyle = theme.paperHex;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 18);
  ctx.fill();

  // 3. 上方照片區域 (y: 46 ~ 376)
  const photoX = 46;
  const photoY = 46;
  const photoW = width - 92;
  const photoH = 330;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(photoX, photoY, photoW, photoH, 12);
  ctx.clip();

  let imageDrawn = false;
  if (card.imageUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = card.imageUrl!;
      });
      // Cover 比例置中裁切繪製
      const scale = Math.max(photoW / img.width, photoH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const drawX = photoX + (photoW - drawW) / 2;
      const drawY = photoY + (photoH - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      imageDrawn = true;
    } catch {
      imageDrawn = false;
    }
  }

  // 若無上傳照片，繪製精緻的賽博粉藍聖誕插畫預設圖
  if (!imageDrawn) {
    const bgGrad = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
    bgGrad.addColorStop(0, '#1B0B1E');
    bgGrad.addColorStop(0.5, '#261738');
    bgGrad.addColorStop(1, '#122238');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(photoX, photoY, photoW, photoH);

    // 繪製幾何發光聖誕樹剪影
    ctx.fillStyle = theme.frameHex;
    ctx.beginPath();
    ctx.moveTo(width / 2, photoY + 55);
    ctx.lineTo(width / 2 - 85, photoY + 235);
    ctx.lineTo(width / 2 + 85, photoY + 235);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MERRY CHRISTMAS', width / 2, photoY + 282);
  }
  ctx.restore();

  // 照片內細框線
  ctx.strokeStyle = theme.accentHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(photoX, photoY, photoW, photoH, 12);
  ctx.stroke();

  // 4. 分隔裝飾線與標題
  ctx.fillStyle = theme.accentHex;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦ SEASON’S GREETINGS ✦', width / 2, 414);

  // 5. 下方留言區域 (自動換行排版)
  ctx.fillStyle = theme.textHex;
  ctx.font = '600 25px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';

  const msg = card.message.trim() || '願這個聖誕節充滿星光與溫暖奇蹟！';
  const maxLineWidth = width - 104;
  const lines: string[] = [];
  let currentLine = '';

  for (const char of msg) {
    if (char === '\n') {
      lines.push(currentLine);
      currentLine = '';
      continue;
    }
    const testLine = currentLine + char;
    if (ctx.measureText(testLine).width > maxLineWidth) {
      lines.push(currentLine);
      currentLine = char;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);

  const displayLines = lines.slice(0, 5);
  const lineHeight = 36;
  const startTextY = 460;
  displayLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startTextY + idx * lineHeight);
  });

  // 6. 底部署名
  if (card.author && card.author.trim()) {
    ctx.fillStyle = theme.frameDarkHex;
    ctx.font = 'italic 600 20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`— ${card.author.trim()}`, width - 52, height - 46);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 計算新賀卡在聖誕樹外圍的黃金螺旋不重疊掛載位置
 */
function computeCardHangTransform(index: number): {
  treePos: [number, number, number];
  explodePos: [number, number, number];
  yaw: number;
} {
  // 黃金角分佈，讓每張賀卡均勻環繞於樹身中下段至中上段，避免互相遮擋
  const goldenAngle = 2.39996323;
  const theta = index * goldenAngle + 0.4;
  const hRatio = 0.16 + ((index * 0.27) % 0.64); // 高度比例 0.16 ~ 0.80
  const treeHeight = 9.2;
  const baseRadius = 3.7;
  const yOffset = -4.2;

  const y = hRatio * treeHeight + yOffset;
  const outerRadius = (1 - hRatio) * baseRadius + 0.68; // 懸掛在樹葉最外緣外側，清楚可見

  const tx = Math.cos(theta) * outerRadius;
  const tz = Math.sin(theta) * outerRadius;

  // 卡片正面朝外 (法線指向樹心外側)
  const yaw = Math.atan2(tx, tz);

  // 爆發狀態的漂浮位置
  const expR = 6.2 + (index % 5) * 1.4;
  const ex = Math.cos(theta) * expR;
  const ey = (hRatio - 0.45) * 7.5;
  const ez = Math.sin(theta) * expR;

  return {
    treePos: [tx, y, tz],
    explodePos: [ex, ey, ez],
    yaw,
  };
}

/**
 * 建構 BOYNEXTDOOR 官方應援手燈 3D 模型 (依據正面與側面視角圖精細建模)
 * 包含：白色握柄、門形開關按鈕、側邊充電孔、BOYNEXTDOOR 環身字樣、透明水晶球罩、發光冰藍小屋與透明小屋輪廓外框
 */
function createLightStick3D(): {
  group: THREE.Group;
  houseMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  baseGlowMat: THREE.MeshStandardMaterial;
  innerLight: THREE.PointLight;
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();

  // 1. 材質定義
  const matteWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F4F6F9',
      roughness: 0.32,
      metalness: 0.08,
    })
  );

  const seamSilverMat = track(
    new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.4,
      metalness: 0.35,
    })
  );

  // 2. 下半部圓柱握柄 (y: 0.0 ~ 2.15)
  const capGeo = track(new THREE.CylinderGeometry(0.32, 0.31, 0.36, 48));
  const capMesh = new THREE.Mesh(capGeo, matteWhiteMat);
  capMesh.position.y = 0.18;
  root.add(capMesh);

  // 電池蓋細微接縫環
  const seamGeo = track(new THREE.TorusGeometry(0.321, 0.008, 12, 48));
  const seamMesh = new THREE.Mesh(seamGeo, seamSilverMat);
  seamMesh.rotation.x = Math.PI / 2;
  seamMesh.position.y = 0.365;
  root.add(seamMesh);

  // 主握柄圓柱
  const handleGeo = track(new THREE.CylinderGeometry(0.33, 0.32, 1.78, 48));
  const handleMesh = new THREE.Mesh(handleGeo, matteWhiteMat);
  handleMesh.position.y = 1.26;
  root.add(handleMesh);

  // 3. 握柄正面：經典拱頂「門形開關按鈕」(Door Button)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(0, 1.56, 0.325);
  root.add(doorGroup);

  // 門形外框 (下半矩形 + 上半半圓拱頂)
  const doorShape = new THREE.Shape();
  const dw = 0.115;
  const dh = 0.14;
  doorShape.moveTo(-dw, -dh);
  doorShape.lineTo(dw, -dh);
  doorShape.lineTo(dw, 0.03);
  doorShape.absarc(0, 0.03, dw, 0, Math.PI, false);
  doorShape.lineTo(-dw, -dh);

  const doorFrameGeo = track(
    new THREE.ExtrudeGeometry(doorShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
    })
  );
  const doorFrameMesh = new THREE.Mesh(doorFrameGeo, seamSilverMat);
  doorGroup.add(doorFrameMesh);

  // 門內上下分層按鍵面板與小門把
  const upperDoorGeo = track(new THREE.CylinderGeometry(0.088, 0.088, 0.032, 24, 1, false, 0, Math.PI));
  const upperDoorMesh = new THREE.Mesh(upperDoorGeo, matteWhiteMat);
  upperDoorMesh.rotation.z = Math.PI / 2;
  upperDoorMesh.rotation.y = Math.PI / 2;
  upperDoorMesh.position.set(0, 0.03, 0.015);
  doorGroup.add(upperDoorMesh);

  const lowerDoorGeo = track(new THREE.BoxGeometry(0.175, 0.14, 0.032));
  const lowerDoorMesh = new THREE.Mesh(lowerDoorGeo, matteWhiteMat);
  lowerDoorMesh.position.set(0, -0.055, 0.016);
  doorGroup.add(lowerDoorMesh);

  const knobGeo = track(new THREE.SphereGeometry(0.014, 12, 12));
  const knobMesh = new THREE.Mesh(knobGeo, seamSilverMat);
  knobMesh.position.set(-0.052, -0.05, 0.036);
  doorGroup.add(knobMesh);

  // 側邊充電孔細節 (如側面圖所示)
  const portGeo = track(new THREE.BoxGeometry(0.018, 0.12, 0.045));
  const portMat = track(new THREE.MeshBasicMaterial({ color: '#1E293B' }));
  const portMesh = new THREE.Mesh(portGeo, portMat);
  portMesh.position.set(0.324, 1.62, 0);
  root.add(portMesh);

  // 4. 寬版白色頸環 + 立體 BOYNEXTDOOR 環繞字樣貼圖
  const collarCanvas = document.createElement('canvas');
  collarCanvas.width = 1024;
  collarCanvas.height = 192;
  const cCtx = collarCanvas.getContext('2d')!;
  cCtx.fillStyle = '#F4F6F9';
  cCtx.fillRect(0, 0, 1024, 192);

  // 繪製柔和立體浮雕陰影與字體
  cCtx.font = '800 44px "Inter", "Arial Black", sans-serif';
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'middle';
  // 浮雕高光與陰影
  cCtx.fillStyle = '#CBD5E1';
  cCtx.fillText('BOYNEXTDOOR', 514, 100);
  cCtx.fillStyle = '#FFFFFF';
  cCtx.fillText('BOYNEXTDOOR', 510, 96);
  cCtx.fillStyle = '#94A3B8';
  cCtx.fillText('BOYNEXTDOOR', 512, 98);

  const collarTex = track(new THREE.CanvasTexture(collarCanvas));
  collarTex.colorSpace = THREE.SRGBColorSpace;
  // 調整 offset 讓字樣正對前方 (+Z)
  collarTex.wrapS = THREE.RepeatWrapping;
  collarTex.offset.x = 0.25;

  const collarSideMat = track(
    new THREE.MeshStandardMaterial({
      map: collarTex,
      roughness: 0.3,
      metalness: 0.1,
    })
  );
  const collarGeo = track(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 64));
  const collarMesh = new THREE.Mesh(collarGeo, [collarSideMat, matteWhiteMat, matteWhiteMat]);
  collarMesh.position.y = 2.32;
  root.add(collarMesh);

  // 5. 球罩內部發光冰藍底座圓盤 (y: 2.52)
  const baseGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E0F7FF',
      emissive: '#7DD3FC',
      emissiveIntensity: 1.35,
      roughness: 0.2,
    })
  );
  const baseDiskGeo = track(new THREE.CylinderGeometry(0.66, 0.56, 0.13, 48));
  const baseDiskMesh = new THREE.Mesh(baseDiskGeo, baseGlowMat);
  baseDiskMesh.position.y = 2.56;
  root.add(baseDiskMesh);

  // 6. 球體中央：發光 3D 小房子 (House Core) + 外層透明壓克力小屋輪廓框
  const houseGroup = new THREE.Group();
  houseGroup.position.set(0, 2.62, 0);
  root.add(houseGroup);

  const houseMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F0F9FF',
      emissive: '#BAE6FD',
      emissiveIntensity: 1.25,
      roughness: 0.22,
    })
  );

  const roofMat = track(
    new THREE.MeshStandardMaterial({
      color: '#7DD3FC',
      emissive: '#38BDF8',
      emissiveIntensity: 1.15,
      roughness: 0.25,
    })
  );

  // 小屋主體五邊形拉伸 (寬 0.64, 牆高 0.44, 屋頂尖端 0.72, 深度 0.44)
  const houseBodyShape = new THREE.Shape();
  houseBodyShape.moveTo(-0.31, 0);
  houseBodyShape.lineTo(0.31, 0);
  houseBodyShape.lineTo(0.31, 0.42);
  houseBodyShape.lineTo(0, 0.68);
  houseBodyShape.lineTo(-0.31, 0.42);
  houseBodyShape.closePath();

  const houseBodyGeo = track(
    new THREE.ExtrudeGeometry(houseBodyShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  houseBodyGeo.translate(0, 0, -0.21);
  const houseBodyMesh = new THREE.Mesh(houseBodyGeo, houseMat);
  houseGroup.add(houseBodyMesh);

  // 小屋正面內凹門框細節
  const frontDoorRecessGeo = track(new THREE.BoxGeometry(0.15, 0.27, 0.03));
  const frontDoorRecessMat = track(
    new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: '#7DD3FC',
      emissiveIntensity: 0.85,
    })
  );
  const frontDoorRecessMesh = new THREE.Mesh(frontDoorRecessGeo, frontDoorRecessMat);
  frontDoorRecessMesh.position.set(0, 0.135, 0.215);
  houseGroup.add(frontDoorRecessMesh);

  // 藍色斜屋頂 (兩側屋簷)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.42, 0.35);
  roofShape.lineTo(0, 0.73);
  roofShape.lineTo(0.42, 0.35);
  roofShape.lineTo(0.37, 0.30);
  roofShape.lineTo(0, 0.64);
  roofShape.lineTo(-0.37, 0.30);
  roofShape.closePath();

  const roofGeo = track(
    new THREE.ExtrudeGeometry(roofShape, {
      depth: 0.48,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  roofGeo.translate(0, 0, -0.24);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  houseGroup.add(roofMesh);

  // 外層透明壓克力小屋輪廓框 (如正面/側面圖所示包覆小屋的透明邊框板)
  const acrylicOutlineShape = new THREE.Shape();
  acrylicOutlineShape.moveTo(-0.40, 0);
  acrylicOutlineShape.lineTo(0.40, 0);
  acrylicOutlineShape.lineTo(0.40, 0.44);
  acrylicOutlineShape.lineTo(0.50, 0.44);
  acrylicOutlineShape.lineTo(0, 0.86);
  acrylicOutlineShape.lineTo(-0.50, 0.44);
  acrylicOutlineShape.lineTo(-0.40, 0.44);
  acrylicOutlineShape.closePath();

  const acrylicHole = new THREE.Path();
  acrylicHole.moveTo(-0.33, 0.02);
  acrylicHole.lineTo(-0.33, 0.41);
  acrylicHole.lineTo(0, 0.71);
  acrylicHole.lineTo(0.33, 0.41);
  acrylicHole.lineTo(0.33, 0.02);
  acrylicHole.closePath();
  acrylicOutlineShape.holes.push(acrylicHole);

  const acrylicGeo = track(
    new THREE.ExtrudeGeometry(acrylicOutlineShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  acrylicGeo.translate(0, 0, -0.025);

  const acrylicMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.45,
      roughness: 0.1,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  const acrylicMesh = new THREE.Mesh(acrylicGeo, acrylicMat);
  houseGroup.add(acrylicMesh);

  // 7. 透明水晶球罩 (Dome Sphere)
  const domeGeo = track(new THREE.SphereGeometry(0.92, 64, 48));
  const domeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#E0F2FE',
      transparent: true,
      opacity: 0.24,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.45,
      depthWrite: false,
    })
  );
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  domeMesh.position.set(0, 3.22, 0);
  root.add(domeMesh);

  // 球罩內部柔和點光源
  const innerLight = new THREE.PointLight('#7DD3FC', 2.8, 6.5, 1.8);
  innerLight.position.set(0, 3.1, 0.35);
  root.add(innerLight);

  return {
    group: root,
    houseMat,
    roofMat,
    baseGlowMat,
    innerLight,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ============================================================================
// 3. 主應用程式與原生 Three.js + MediaPipe AI 手勢引擎整合
// ============================================================================

export function App() {
  const [treeMode, setTreeMode] = useState<TreeMode>('TREE');
  const treeModeRef = useRef<TreeMode>('TREE');

  // 雲端即時共享連線與訪客身份狀態
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isCloudSynced, setIsCloudSynced] = useState<boolean>(false);
  const dbRef = useRef<Firestore | null>(null);
  const appIdRef = useRef<string>('default-app-id');

  // 訪客聖誕賀卡狀態 (預設包含 2 張歡迎賀卡，並與雲端即時同步所有訪客賀卡)
  const [cards, setCards] = useState<GreetingCardData[]>(DEFAULT_WELCOME_CARDS);

  // 賀卡建立彈窗與檢視彈窗狀態
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<GreetingCardData | null>(null);
  const [sceneReadyTick, setSceneReadyTick] = useState<number>(0);
  const [draftColor, setDraftColor] = useState<CardThemeColor>('GOLD');
  const [draftMessage, setDraftMessage] = useState('');
  const [draftAuthor, setDraftAuthor] = useState('');
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [rawImageSize, setRawImageSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [cropZoom, setCropZoom] = useState<number>(1);
  const [cropOffset, setCropOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingCrop, setIsDraggingCrop] = useState<boolean>(false);
  const [isSubmittingCard, setIsSubmittingCard] = useState<boolean>(false);
  const cropViewportRef = useRef<HTMLDivElement | null>(null);
  const cropDragStartRef = useRef<{ x: number; y: number; origX: number; origY: number }>({
    x: 0,
    y: 0,
    origX: 0,
    origY: 0,
  });

  // 背景音樂單曲循環播放狀態 (純粹使用您上傳的 123-78 (Carol Ver.).mp3 原曲，絕不使用其他替代音樂)
  const [hasEnteredExperience, setHasEnteredExperience] = useState<boolean>(false);
  const [isPlayingMusic, setIsPlayingMusic] = useState<boolean>(false);
  const [isMutedMusic, setIsMutedMusic] = useState<boolean>(false);
  const [audioSrc, setAudioSrc] = useState<string>('./123-78 (Carol Ver.).mp3');
  const [audioErrorHint, setAudioErrorHint] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUploadRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [handState, setHandState] = useState<HandTrackingState>({
    isActive: false,
    isLoading: false,
    error: null,
    gesture: 'NONE',
    cursorX: 0.5,
    cursorY: 0.5,
    handDetected: false,
  });

  // 同步 state 到 ref 供 60fps Three.js 動畫迴圈即時讀取
  useEffect(() => {
    treeModeRef.current = treeMode;
  }, [treeMode]);

  // ==========================================================================
  // 1.5 初始化雲端即時共享服務與匿名身份驗證 (供所有訪客同步瀏覽彼此賀卡)
  // ==========================================================================
  useEffect(() => {
    let unsubscribeAuth: (() => void) | undefined;

    const initCloudSync = async () => {
      try {
        const rawConfig =
          typeof (window as any).__firebase_config !== 'undefined'
            ? (window as any).__firebase_config
            : null;
        if (!rawConfig) return;

        const firebaseConfig =
          typeof rawConfig === 'string' ? JSON.parse(rawConfig) : rawConfig;
        const resolvedAppId =
          typeof (window as any).__app_id !== 'undefined'
            ? String((window as any).__app_id)
            : 'bnd-christmas-tree';
        appIdRef.current = resolvedAppId;

        const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
        const auth = getAuth(app);
        const db = getFirestore(app);
        dbRef.current = db;

        unsubscribeAuth = onAuthStateChanged(auth, (u) => {
          setCloudUser(u);
        });

        const initialToken =
          typeof (window as any).__initial_auth_token !== 'undefined'
            ? (window as any).__initial_auth_token
            : null;

        if (initialToken) {
          await signInWithCustomToken(auth, initialToken);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Cloud sync initialization error:', err);
      }
    };

    initCloudSync();
    return () => {
      if (unsubscribeAuth) unsubscribeAuth();
    };
  }, []);

  // 監聽公共賀卡集合，即時將所有訪客的新賀卡同步至 3D 聖誕樹
  useEffect(() => {
    const db = dbRef.current;
    if (!db || !cloudUser) return;

    const cardsCollection = collection(
      db,
      'artifacts',
      appIdRef.current,
      'public',
      'data',
      'greeting_cards'
    );

    const unsubscribeSnapshot = onSnapshot(
      cardsCollection,
      (snapshot) => {
        const remoteList: GreetingCardData[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          remoteList.push({
            id: docSnap.id,
            color: (data.color as CardThemeColor) || 'GOLD',
            message: String(data.message || ''),
            imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : null,
            author: typeof data.author === 'string' ? data.author : undefined,
            createdAt: Number(data.createdAt || Date.now()),
            treePos: [0, 0, 0],
            explodePos: [0, 0, 0],
            yaw: 0,
            phase: Number(data.phase ?? 0.8),
          });
        });

        // 在記憶體中依建立時間排序，並與預設歡迎賀卡合併計算不重疊的 3D 螺旋掛載座標
        remoteList.sort((a, b) => a.createdAt - b.createdAt);

        const combined: GreetingCardData[] = [
          ...DEFAULT_WELCOME_CARDS,
          ...remoteList,
        ].map((item, idx) => {
          if (idx < DEFAULT_WELCOME_CARDS.length) {
            return item;
          }
          const transform = computeCardHangTransform(idx);
          return {
            ...item,
            treePos: transform.treePos,
            explodePos: transform.explodePos,
            yaw: transform.yaw,
          };
        });

        setCards(combined);
        setIsCloudSynced(true);
      },
      (error) => {
        console.error('Greeting cards realtime sync error:', error);
      }
    );

    return () => {
      unsubscribeSnapshot();
    };
  }, [cloudUser]);

  // 3D 場景容器與控制器參照
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const cardsGroupRef = useRef<THREE.Group | null>(null);
  const cardMeshesMapRef = useRef<
    Map<
      string,
      {
        group: THREE.Group;
        data: GreetingCardData;
        frontMat: THREE.MeshStandardMaterial;
        backMat: THREE.MeshStandardMaterial;
        frameMat: THREE.MeshStandardMaterial;
        frontTex: THREE.Texture;
      }
    >
  >(new Map());

  const rotationVelocityRef = useRef<number>(0);
  const manualRotationOffsetRef = useRef<number>(0);
  const isDraggingHandRef = useRef<boolean>(false);

  // MediaPipe 攝影機與模型參照
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const handLandmarkerRef = useRef<any>(null);
  const handAnimFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // 手勢追蹤狀態平滑與位移記錄
  const prevPalmXRef = useRef<number | null>(null);
  const gestureStabilityCounterRef = useRef<{ type: GestureType; count: number }>({
    type: 'NONE',
    count: 0,
  });

  // 重置相機視角
  const handleResetView = useCallback(() => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 1.2, 13.5);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
    rotationVelocityRef.current = 0;
  }, []);

  // ==========================================================================
  // 4.7 BOYNEXTDOOR - 123-78 (Carol Ver.) 純原曲 MP3 單曲循環播放控制
  // ==========================================================================
  const playOriginalMp3 = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = false;
    audio.volume = 0.9;
    audio
      .play()
      .then(() => {
        setAudioErrorHint(false);
        setIsMutedMusic(false);
        setIsPlayingMusic(true);
      })
      .catch(() => {
        // 若預覽沙盒尚未掛載實體 MP3 檔案，提示點擊選取本機 MP3 檔
        setAudioErrorHint(true);
        setIsPlayingMusic(false);
      });
  }, []);

  const handleEnterWithMusic = () => {
    setHasEnteredExperience(true);
    playOriginalMp3();
  };

  const toggleMusicPlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      setIsPlayingMusic(false);
    } else {
      playOriginalMp3();
    }
  };

  const toggleMusicMute = () => {
    const nextMuted = !isMutedMusic;
    setIsMutedMusic(nextMuted);
    const audio = audioRef.current;
    if (audio) {
      audio.muted = nextMuted;
    }
  };

  const handleSelectLocalMp3 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setAudioSrc(blobUrl);
    setAudioErrorHint(false);
    setHasEnteredExperience(true);
    setTimeout(() => {
      const audio = audioRef.current;
      if (audio) {
        audio.muted = false;
        audio.volume = 0.9;
        audio
          .play()
          .then(() => {
            setIsMutedMusic(false);
            setIsPlayingMusic(true);
          })
          .catch(() => {});
      }
    }, 60);
  };

  // ==========================================================================
  // 5. MediaPipe Hand Landmarker AI 手勢辨識整合
  // ==========================================================================
  const stopHandTracking = useCallback(() => {
    if (handAnimFrameRef.current) {
      cancelAnimationFrame(handAnimFrameRef.current);
      handAnimFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    isDraggingHandRef.current = false;
    prevPalmXRef.current = null;
    setHandState((prev) => ({
      ...prev,
      isActive: false,
      isLoading: false,
      gesture: 'NONE',
      handDetected: false,
    }));
  }, []);

  const startHandTracking = useCallback(async () => {
    setHandState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      if (!handLandmarkerRef.current) {
        // @ts-ignore - 動態 ESM CDN 匯入 @mediapipe/tasks-vision
        const vision = await import(
          /* @vite-ignore */
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'
        );
        const { HandLandmarker, FilesetResolver } = vision;

        const filesetResolver = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );

        handLandmarkerRef.current = await HandLandmarker.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }

      setHandState((prev) => ({
        ...prev,
        isActive: true,
        isLoading: false,
        error: null,
      }));

      let lastVideoTime = -1;

      const predictLoop = () => {
        const video = videoRef.current;
        const canvas = canvasOverlayRef.current;
        const landmarker = handLandmarkerRef.current;

        if (!video || !landmarker || !streamRef.current) return;

        if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const results = landmarker.detectForVideo(video, performance.now());

          const ctx = canvas?.getContext('2d');
          if (canvas && ctx) {
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }

          if (results.landmarks && results.landmarks.length > 0) {
            const landmarks = results.landmarks[0];

            // 繪製手部骨架節點於右下角鏡像預覽 Canvas
            if (canvas && ctx) {
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = 'rgba(189, 222, 238, 0.85)';
              for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
                const p1 = landmarks[startIdx];
                const p2 = landmarks[endIdx];
                ctx.beginPath();
                ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
                ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
                ctx.stroke();
              }

              landmarks.forEach((lm: any, idx: number) => {
                const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
                ctx.beginPath();
                ctx.arc(
                  lm.x * canvas.width,
                  lm.y * canvas.height,
                  isTip ? 5 : 3,
                  0,
                  Math.PI * 2
                );
                ctx.fillStyle = idx === 8 ? '#FFFFFF' : isTip ? '#F8C5D1' : '#BDDEEE';
                ctx.fill();
              });
            }

            // 手勢識別演算法 (Pinch/Grab vs Open Hand)
            const wrist = landmarks[0];
            const thumbTip = landmarks[4];
            const indexTip = landmarks[8];
            const middleMcp = landmarks[9];
            const middleTip = landmarks[12];
            const ringTip = landmarks[16];
            const pinkyTip = landmarks[20];

            const palmScale = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y) || 0.15;

            const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);
            const normalizedPinch = pinchDist / palmScale;

            const avgTipDist =
              (Math.hypot(indexTip.x - wrist.x, indexTip.y - wrist.y) +
                Math.hypot(middleTip.x - wrist.x, middleTip.y - wrist.y) +
                Math.hypot(ringTip.x - wrist.x, ringTip.y - wrist.y) +
                Math.hypot(pinkyTip.x - wrist.x, pinkyTip.y - wrist.y)) /
              4;
            const normalizedExtension = avgTipDist / palmScale;

            let detectedGesture: GestureType = 'NONE';
            if (normalizedPinch < 0.42 || normalizedExtension < 1.28) {
              detectedGesture = 'PINCH_GRAB';
            } else if (normalizedExtension > 1.58) {
              detectedGesture = 'OPEN_HAND';
            }

            if (detectedGesture !== 'NONE') {
              if (gestureStabilityCounterRef.current.type === detectedGesture) {
                gestureStabilityCounterRef.current.count += 1;
              } else {
                gestureStabilityCounterRef.current = { type: detectedGesture, count: 1 };
              }

              if (gestureStabilityCounterRef.current.count >= 4) {
                if (detectedGesture === 'PINCH_GRAB') {
                  setTreeMode('TREE');
                } else if (detectedGesture === 'OPEN_HAND') {
                  setTreeMode('EXPLODE');
                }
              }
            }

            // 手掌張開並左右移動時高靈敏度拖曳旋轉
            const mirroredPalmX = 1 - middleMcp.x;
            const mirroredIndexX = 1 - indexTip.x;
            const indexY = indexTip.y;

            if (detectedGesture === 'OPEN_HAND') {
              isDraggingHandRef.current = true;
              if (prevPalmXRef.current !== null) {
                const deltaX = mirroredPalmX - prevPalmXRef.current;
                const sensitivity = 6.8;
                manualRotationOffsetRef.current += deltaX * sensitivity;
                rotationVelocityRef.current = deltaX * 26.0;
              }
              prevPalmXRef.current = mirroredPalmX;
            } else {
              isDraggingHandRef.current = false;
              prevPalmXRef.current = mirroredPalmX;
            }

            setHandState((prev) => ({
              ...prev,
              handDetected: true,
              gesture: detectedGesture,
              cursorX: mirroredIndexX,
              cursorY: indexY,
            }));
          } else {
            isDraggingHandRef.current = false;
            prevPalmXRef.current = null;
            setHandState((prev) => ({
              ...prev,
              handDetected: false,
              gesture: 'NONE',
            }));
          }
        }

        handAnimFrameRef.current = requestAnimationFrame(predictLoop);
      };

      handAnimFrameRef.current = requestAnimationFrame(predictLoop);
    } catch (err: any) {
      console.error('AI Hand Tracking Initialization Error:', err);
      stopHandTracking();
      setHandState((prev) => ({
        ...prev,
        isLoading: false,
        isActive: false,
        error:
          err?.name === 'NotAllowedError'
            ? '請允許攝影機權限以啟用 AI 手勢控制'
            : '無法啟動攝影機或載入 MediaPipe 模型，您仍可使用滑鼠與下方按鈕操作',
      }));
    }
  }, [stopHandTracking]);

  useEffect(() => {
    return () => {
      stopHandTracking();
    };
  }, [stopHandTracking]);

  const toggleHandTracking = () => {
    if (handState.isActive || handState.isLoading) {
      stopHandTracking();
    } else {
      startHandTracking();
    }
  };

  // ==========================================================================
  // 6. 賀卡照片上傳、自由縮放/拖曳裁切與建立 3D 賀卡邏輯
  // ==========================================================================
  const clampCropOffset = useCallback(
    (x: number, y: number, zoom: number, imgW: number, imgH: number) => {
      const boxW = 340;
      const boxH = 192;
      const baseScale = Math.max(boxW / imgW, boxH / imgH);
      const renderedW = imgW * baseScale * zoom;
      const renderedH = imgH * baseScale * zoom;
      const maxX = Math.max(0, (renderedW - boxW) / 2);
      const maxY = Math.max(0, (renderedH - boxH) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    []
  );

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        setRawImageSize({ w: img.width || 1, h: img.height || 1 });
        setRawImageSrc(dataUrl);
        setCropZoom(1);
        setCropOffset({ x: 0, y: 0 });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setCropZoom(clampedZoom);
    setCropOffset((prev) =>
      clampCropOffset(prev.x, prev.y, clampedZoom, rawImageSize.w, rawImageSize.h)
    );
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rawImageSrc) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingCrop(true);
    cropDragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: cropOffset.x,
      origY: cropOffset.y,
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCrop || !rawImageSrc) return;
    const dx = e.clientX - cropDragStartRef.current.x;
    const dy = e.clientY - cropDragStartRef.current.y;
    const next = clampCropOffset(
      cropDragStartRef.current.origX + dx,
      cropDragStartRef.current.origY + dy,
      cropZoom,
      rawImageSize.w,
      rawImageSize.h
    );
    setCropOffset(next);
  };

  const handleCropPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingCrop) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setIsDraggingCrop(false);
    }
  };

  const exportCroppedPhotoDataUrl = async (): Promise<string | null> => {
    if (!rawImageSrc) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const outW = 520;
        const outH = 294;
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawImageSrc);
          return;
        }
        const viewportW = cropViewportRef.current?.clientWidth || 340;
        const ratio = outW / viewportW;
        const baseScale = Math.max(outW / img.width, outH / img.height);
        const drawW = img.width * baseScale * cropZoom;
        const drawH = img.height * baseScale * cropZoom;
        const drawX = (outW - drawW) / 2 + cropOffset.x * ratio;
        const drawY = (outH - drawH) / 2 + cropOffset.y * ratio;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(rawImageSrc);
      img.src = rawImageSrc;
    });
  };

  const handleCreateAndHangCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingCard) return;
    setIsSubmittingCard(true);
    try {
      const croppedImageUrl = await exportCroppedPhotoDataUrl();
      const transform = computeCardHangTransform(cards.length);
      const createdAt = Date.now();
      const phase = Math.random() * Math.PI * 2;
      const finalMessage = draftMessage.trim() || '願這個聖誕節充滿星光與溫暖奇蹟！';
      const finalAuthor = draftAuthor.trim() || '';

      if (dbRef.current && cloudUser) {
        // 寫入公共雲端賀卡集合，讓所有訪客即時看到這張新賀卡
        const cardsCollection = collection(
          dbRef.current,
          'artifacts',
          appIdRef.current,
          'public',
          'data',
          'greeting_cards'
        );
        await addDoc(cardsCollection, {
          color: draftColor,
          message: finalMessage,
          imageUrl: croppedImageUrl,
          author: finalAuthor,
          createdAt,
          phase,
          creatorUid: cloudUser.uid,
        });
      } else {
        // 若離線或本機未連線雲端時的即時畫面更新備援
        const newCard: GreetingCardData = {
          id: `card-${createdAt}-${Math.random().toString(36).slice(2, 7)}`,
          color: draftColor,
          message: finalMessage,
          imageUrl: croppedImageUrl,
          author: finalAuthor || undefined,
          createdAt,
          treePos: transform.treePos,
          explodePos: transform.explodePos,
          yaw: transform.yaw,
          phase,
        };
        setCards((prev) => [...prev, newCard]);
      }

      setDraftMessage('');
      setDraftAuthor('');
      setRawImageSrc(null);
      setCropZoom(1);
      setCropOffset({ x: 0, y: 0 });
      setIsComposerOpen(false);
    } catch (err) {
      console.error('Failed to publish greeting card:', err);
    } finally {
      setIsSubmittingCard(false);
    }
  };

  // ==========================================================================
  // 7. 同步 3D 聖誕賀卡實體網格到 Three.js 場景中
  // ==========================================================================
  useEffect(() => {
    const cardsGroup = cardsGroupRef.current;
    if (!cardsGroup) return;

    let cancelled = false;

    const syncCardsTo3D = async () => {
      const existingIds = new Set(cardMeshesMapRef.current.keys());
      const currentIds = new Set(cards.map((c) => c.id));

      for (const oldId of existingIds) {
        if (!currentIds.has(oldId)) {
          const entry = cardMeshesMapRef.current.get(oldId);
          if (entry) {
            cardsGroup.remove(entry.group);
            entry.frontMat.dispose();
            entry.backMat.dispose();
            entry.frameMat.dispose();
            entry.frontTex.dispose();
            cardMeshesMapRef.current.delete(oldId);
          }
        }
      }

      for (const card of cards) {
        if (cardMeshesMapRef.current.has(card.id)) continue;
        const frontTex = await buildCardFrontTexture(card);
        if (cancelled || !cardsGroupRef.current) {
          frontTex.dispose();
          return;
        }

        const theme = CARD_THEMES[card.color];
        const cardHolder = new THREE.Group();
        cardHolder.position.set(...card.treePos);
        cardHolder.rotation.y = card.yaw;
        cardHolder.userData = { cardId: card.id };

        const frameMat = new THREE.MeshStandardMaterial({
          color: theme.frameHex,
          metalness: 0.85,
          roughness: 0.22,
        });
        const frontMat = new THREE.MeshStandardMaterial({
          map: frontTex,
          roughness: 0.35,
          metalness: 0.08,
        });
        const backMat = new THREE.MeshStandardMaterial({
          color: theme.frameDarkHex,
          metalness: 0.78,
          roughness: 0.28,
        });

        const boxGeo = new THREE.BoxGeometry(0.68, 0.9, 0.028);
        const cardMesh = new THREE.Mesh(boxGeo, [
          frameMat,
          frameMat,
          frameMat,
          frameMat,
          frontMat,
          backMat,
        ]);
        cardMesh.userData = { cardId: card.id };
        cardHolder.add(cardMesh);

        // 頂部金屬吊環
        const ringGeo = new THREE.TorusGeometry(0.06, 0.014, 10, 24);
        const ringMesh = new THREE.Mesh(ringGeo, frameMat);
        ringMesh.position.set(0, 0.49, 0);
        cardHolder.add(ringMesh);

        cardsGroupRef.current.add(cardHolder);
        cardMeshesMapRef.current.set(card.id, {
          group: cardHolder,
          data: card,
          frontMat,
          backMat,
          frameMat,
          frontTex,
        });
      }
    };

    syncCardsTo3D();
    return () => {
      cancelled = true;
    };
  }, [cards, sceneReadyTick]);

  // ==========================================================================
  // 8. 核心 Three.js 3D 聖誕樹引擎 (7,550 實例幾何體 + 樹頂之星 + BOYNEXTDOOR 手燈)
  // ==========================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COLORS.BG);
    scene.fog = new THREE.FogExp2(COLORS.BG, 0.024);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 150);
    camera.position.set(0, 1.2, 13.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    container.appendChild(renderer.domElement);

    // 環境反射貼圖
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // 軌道視角控制器
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI * 0.54;
    controlsRef.current = controls;

    // 柔和雙向邊緣光與主補光 (控制亮度避免刺眼)
    const ambientLight = new THREE.AmbientLight('#F8E8F2', 0.85);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight('#FFF5FA', 1.45);
    keyLight.position.set(6, 10, 8);
    scene.add(keyLight);

    const blueRimLight = new THREE.DirectionalLight(COLORS.PASTEL_BLUE, 1.6);
    blueRimLight.position.set(-8, 5, -6);
    scene.add(blueRimLight);

    const pinkRimLight = new THREE.DirectionalLight(COLORS.PASTEL_PINK, 1.5);
    pinkRimLight.position.set(8, 3, -7);
    scene.add(pinkRimLight);

    // 後處理溫潤 Bloom 輝光管線
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.16, // 溫和輝光強度
      0.55,
      1.02  // 高閾值防止過曝閃爍
    );
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    // 聖誕樹主群組 (隨旋轉速度與手勢拖曳轉動)
    const treeGroup = new THREE.Group();
    scene.add(treeGroup);

    // 1. 底部全息發光地板環
    const floorGeo = new THREE.RingGeometry(0.1, 4.6, 64);
    const floorMat = new THREE.MeshBasicMaterial({
      color: '#BDDEEE',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -4.25;
    scene.add(floorMesh);

    const outerRingGeo = new THREE.RingGeometry(4.52, 4.62, 64);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#F8C5D1',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const outerRingMesh = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRingMesh.rotation.x = -Math.PI / 2;
    outerRingMesh.position.y = -4.24;
    scene.add(outerRingMesh);

    // 2. 樹心內部彩蛋：BOYNEXTDOOR 官方應援手燈 3D 模型
    const lightStick = createLightStick3D();
    lightStick.group.position.set(0, -4.22, 0);
    lightStick.group.scale.setScalar(0.88);
    scene.add(lightStick.group);

    // 3. 7,550 個實例化 3D 幾何體資料建構
    const treeHeight = 9.2;
    const baseRadius = 3.7;
    const yOffset = -4.2;

    // (A) 5,200 個八面體樹葉
    const foliageGeo = new THREE.OctahedronGeometry(0.16, 0);
    const foliageMat = new THREE.MeshStandardMaterial({
      metalness: 0.72,
      roughness: 0.32,
    });
    const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, COUNTS.FOLIAGE);
    const foliageData: InstanceTransformData[] = [];
    const cBlue = new THREE.Color(COLORS.PASTEL_BLUE);
    const cPink = new THREE.Color(COLORS.PASTEL_PINK);
    const cRose = new THREE.Color(COLORS.DEEP_ROSE);
    const tempColor = new THREE.Color();

    for (let i = 0; i < COUNTS.FOLIAGE; i++) {
      const hRatio = Math.pow(Math.random(), 0.85);
      const y = hRatio * treeHeight + yOffset;
      const tierWave = 1 + 0.12 * Math.sin(hRatio * Math.PI * 7);
      const maxR = (1 - hRatio) * baseRadius * tierWave;
      const r = maxR * (0.28 + 0.72 * Math.sqrt(Math.random()));
      const theta = Math.random() * Math.PI * 2;

      foliageData.push({
        treePos: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        explodePos: generateExplodePosition(4.5, 14.5),
        treeRot: new THREE.Euler(
          Math.random() * Math.PI,
          Math.random() * Math.PI,
          Math.random() * Math.PI
        ),
        explodeRot: new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2
        ),
        scale: 0.55 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 0.8,
      });

      const pick = Math.random();
      if (pick < 0.48) tempColor.copy(cBlue);
      else if (pick < 0.86) tempColor.copy(cPink);
      else tempColor.copy(cRose);
      foliageMesh.setColorAt(i, tempColor);
    }
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    treeGroup.add(foliageMesh);

    // (B) 600 個鏡面立方體裝飾
    const cubeGeo = new THREE.BoxGeometry(0.15, 0.15, 0.15);
    const cubeMat = new THREE.MeshStandardMaterial({
      metalness: 0.92,
      roughness: 0.08,
    });
    const cubeMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, COUNTS.ORNAMENTS_CUBE);
    const cubeData: InstanceTransformData[] = [];
    const cWhite = new THREE.Color(COLORS.PURE_WHITE);
    const cLavLight = new THREE.Color(COLORS.LAVENDER_LIGHT);

    for (let i = 0; i < COUNTS.ORNAMENTS_CUBE; i++) {
      const hRatio = 0.05 + Math.random() * 0.88;
      const y = hRatio * treeHeight + yOffset;
      const r = (1 - hRatio) * baseRadius * (0.86 + Math.random() * 0.18);
      const theta = Math.random() * Math.PI * 2;

      cubeData.push({
        treePos: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        explodePos: generateExplodePosition(5.2, 15.5),
        treeRot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        explodeRot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        scale: 0.65 + Math.random() * 0.75,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.9,
      });

      tempColor.copy(Math.random() > 0.45 ? cWhite : cLavLight);
      cubeMesh.setColorAt(i, tempColor);
    }
    if (cubeMesh.instanceColor) cubeMesh.instanceColor.needsUpdate = true;
    treeGroup.add(cubeMesh);

    // (C) 600 個寶石二十面體裝飾
    const icoGeo = new THREE.IcosahedronGeometry(0.12, 0);
    const icoMat = new THREE.MeshStandardMaterial({
      metalness: 0.94,
      roughness: 0.06,
    });
    const icoMesh = new THREE.InstancedMesh(icoGeo, icoMat, COUNTS.ORNAMENTS_ICO);
    const icoData: InstanceTransformData[] = [];
    const cLavDeep = new THREE.Color(COLORS.LAVENDER_DEEP);
    const cIce = new THREE.Color(COLORS.ICE_CYAN);

    for (let i = 0; i < COUNTS.ORNAMENTS_ICO; i++) {
      const hRatio = 0.04 + Math.random() * 0.9;
      const y = hRatio * treeHeight + yOffset;
      const r = (1 - hRatio) * baseRadius * (0.85 + Math.random() * 0.2);
      const theta = Math.random() * Math.PI * 2;

      icoData.push({
        treePos: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        explodePos: generateExplodePosition(5.0, 15.0),
        treeRot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        explodeRot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        scale: 0.7 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 0.9,
      });

      const rPick = Math.random();
      if (rPick < 0.4) tempColor.copy(cWhite);
      else if (rPick < 0.72) tempColor.copy(cLavDeep);
      else tempColor.copy(cIce);
      icoMesh.setColorAt(i, tempColor);
    }
    if (icoMesh.instanceColor) icoMesh.instanceColor.needsUpdate = true;
    treeGroup.add(icoMesh);

    // (D) 1,150 個流光四面體螺旋絲帶 (3.2 圈環繞樹身)
    const ribbonGeo = new THREE.TetrahedronGeometry(0.075, 0);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#BDDEEE',
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.5,
    });
    const ribbonMesh = new THREE.InstancedMesh(ribbonGeo, ribbonMat, COUNTS.RIBBON);
    const ribbonData: InstanceTransformData[] = [];

    for (let i = 0; i < COUNTS.RIBBON; i++) {
      const ratio = i / COUNTS.RIBBON;
      const turns = 3.2;
      const angle = ratio * Math.PI * 2 * turns;
      const y = ratio * (treeHeight - 0.3) + yOffset + 0.15;
      const r = (1 - ratio) * (baseRadius + 0.25) + 0.12;
      const jitter = (Math.random() - 0.5) * 0.14;

      ribbonData.push({
        treePos: new THREE.Vector3(
          Math.cos(angle) * (r + jitter),
          y + jitter * 0.5,
          Math.sin(angle) * (r + jitter)
        ),
        explodePos: generateExplodePosition(6.0, 16.0),
        treeRot: new THREE.Euler(angle, ratio * 6, 0),
        explodeRot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        scale: 0.75 + Math.sin(ratio * Math.PI) * 0.45,
        phase: ratio * Math.PI * 10,
        speed: 1.4,
        ribbonRatio: ratio,
      });
    }
    treeGroup.add(ribbonMesh);

    // 4. 多層立體樹頂之星
    const starGroup = new THREE.Group();
    starGroup.position.set(0, treeHeight + yOffset + 0.35, 0);
    treeGroup.add(starGroup);

    const starMat = new THREE.MeshStandardMaterial({
      color: '#FFF8E7',
      emissive: '#F8C5D1',
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.15,
    });
    const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), starMat);
    const starInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), starMat);
    starInner.rotation.y = Math.PI / 4;
    starInner.rotation.z = Math.PI / 4;
    starGroup.add(starCore, starInner);

    // 5. 背景懸浮微光粒子星塵
    const dustCount = 420;
    const dustGeo = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 34;
      dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 24;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const glowDotTex = createGlowDotTexture();
    const dustMat = new THREE.PointsMaterial({
      size: 0.16,
      map: glowDotTex,
      color: '#BDDEEE',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // 6. 訪客 3D 聖誕賀卡掛載群組與點擊射線偵測 (Raycaster)
    const cardsGroup = new THREE.Group();
    treeGroup.add(cardsGroup);
    cardsGroupRef.current = cardsGroup;
    setSceneReadyTick((t) => t + 1);

    const raycaster = new THREE.Raycaster();
    const pointerDownPos = new THREE.Vector2();

    const onCanvasPointerDown = (e: PointerEvent) => {
      pointerDownPos.set(e.clientX, e.clientY);
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moveDist > 6 || !cardsGroupRef.current) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(cardsGroupRef.current.children, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.cardId) {
          obj = obj.parent;
        }
        const clickedId = obj?.userData?.cardId;
        if (clickedId) {
          const found = cardMeshesMapRef.current.get(clickedId);
          if (found) {
            setSelectedCard(found.data);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);

    // 視窗大小自適應
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 7. 60fps 動畫主迴圈
    let animId = 0;
    const clock = new THREE.Clock();
    let morphProgress = 0; // 0 = TREE, 1 = EXPLODE
    const dummy = new THREE.Object3D();
    const lerpedPos = new THREE.Vector3();

    const updateInstancedGroup = (
      mesh: THREE.InstancedMesh,
      dataList: InstanceTransformData[],
      time: number,
      morph: number
    ) => {
      for (let i = 0; i < dataList.length; i++) {
        const d = dataList[i];
        lerpedPos.lerpVectors(d.treePos, d.explodePos, morph);
        if (morph > 0.01) {
          lerpedPos.y += Math.sin(time * d.speed + d.phase) * 0.16 * morph;
        }
        dummy.position.copy(lerpedPos);
        dummy.rotation.set(
          THREE.MathUtils.lerp(d.treeRot.x, d.explodeRot.x + time * 0.25, morph),
          THREE.MathUtils.lerp(d.treeRot.y, d.explodeRot.y + time * 0.35, morph),
          THREE.MathUtils.lerp(d.treeRot.z, d.explodeRot.z, morph)
        );
        const pulse = 1 + Math.sin(time * 1.4 + d.phase) * 0.04;
        dummy.scale.setScalar(d.scale * pulse);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      const targetMorph = treeModeRef.current === 'EXPLODE' ? 1 : 0;
      morphProgress = THREE.MathUtils.damp(morphProgress, targetMorph, 3.2, dt);

      // 爆發狀態解鎖垂直視角限制，方便 360 度檢視樹心 BOYNEXTDOOR 應援手燈
      controls.maxPolarAngle = THREE.MathUtils.lerp(Math.PI * 0.54, Math.PI * 0.92, morphProgress);

      // 手燈在爆發時緩緩升起並點亮冰藍光芒
      lightStick.group.position.y = THREE.MathUtils.lerp(-4.22, -2.55, morphProgress);
      lightStick.group.rotation.y = elapsed * 0.45;
      lightStick.houseMat.emissiveIntensity = THREE.MathUtils.lerp(0.65, 1.35, morphProgress);
      lightStick.roofMat.emissiveIntensity = THREE.MathUtils.lerp(0.6, 1.25, morphProgress);
      lightStick.innerLight.intensity = THREE.MathUtils.lerp(1.2, 3.2, morphProgress);

      // 更新 7,550 個實例化幾何體
      updateInstancedGroup(foliageMesh, foliageData, elapsed, morphProgress);
      updateInstancedGroup(cubeMesh, cubeData, elapsed, morphProgress);
      updateInstancedGroup(icoMesh, icoData, elapsed, morphProgress);
      updateInstancedGroup(ribbonMesh, ribbonData, elapsed, morphProgress);

      // 樹頂之星與背景星塵微轉
      starGroup.rotation.y = elapsed * 0.65;
      starGroup.position.y =
        treeHeight + yOffset + 0.35 + morphProgress * 1.8 + Math.sin(elapsed * 1.8) * 0.06;
      dustPoints.rotation.y = elapsed * 0.03;

      // 同步賀卡位置 (TREE 掛在樹枝外緣 vs EXPLODE 環繞飄浮)
      cardMeshesMapRef.current.forEach((entry) => {
        const { group, data } = entry;
        const tx = THREE.MathUtils.lerp(data.treePos[0], data.explodePos[0], morphProgress);
        const ty =
          THREE.MathUtils.lerp(data.treePos[1], data.explodePos[1], morphProgress) +
          Math.sin(elapsed * 1.5 + data.phase) * 0.06;
        const tz = THREE.MathUtils.lerp(data.treePos[2], data.explodePos[2], morphProgress);
        group.position.set(tx, ty, tz);
        group.rotation.z = Math.sin(elapsed * 1.3 + data.phase) * 0.05;
      });

      // 聖誕樹自轉 + 手勢拖曳慣性旋轉
      if (!isDraggingHandRef.current) {
        rotationVelocityRef.current *= 0.94;
        manualRotationOffsetRef.current += (0.22 + rotationVelocityRef.current) * dt;
      }
      treeGroup.rotation.y = manualRotationOffsetRef.current;

      controls.update();
      composer.render();
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      controls.dispose();
      composer.dispose();
      pmremGenerator.dispose();
      envTex.dispose();
      foliageGeo.dispose();
      foliageMat.dispose();
      cubeGeo.dispose();
      cubeMat.dispose();
      icoGeo.dispose();
      icoMat.dispose();
      ribbonGeo.dispose();
      ribbonMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      glowDotTex.dispose();
      starMat.dispose();
      lightStick.dispose();
      cardMeshesMapRef.current.forEach((entry) => {
        entry.frontMat.dispose();
        entry.backMat.dispose();
        entry.frameMat.dispose();
        entry.frontTex.dispose();
      });
      cardMeshesMapRef.current.clear();
      cardsGroupRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#050103] text-white select-none font-sans">
      {/* 原生 HTML5 MP3 音訊播放器 (純粹使用您上傳的 123-78 (Carol Ver.).mp3 原曲) */}
      <audio
        ref={audioRef}
        src={audioSrc}
        loop
        preload="auto"
        playsInline
        onPlay={() => {
          setAudioErrorHint(false);
          setIsPlayingMusic(true);
        }}
        onPause={() => setIsPlayingMusic(false)}
        onError={() => {
          setAudioErrorHint(true);
          setIsPlayingMusic(false);
        }}
      />
      <input
        ref={audioUploadRef}
        type="file"
        accept="audio/mp3,audio/*"
        onChange={handleSelectLocalMp3}
        className="hidden"
      />

      {/* 核心 3D WebGL 聖誕樹渲染畫布掛載點 */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full z-0" />

      {/* 進場儀式遮罩：點一下即可同時進入 3D 聖誕樹並播放您的原曲 MP3 */}
      {!hasEnteredExperience && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050103]/85 backdrop-blur-lg">
          <div className="max-w-md w-full rounded-3xl bg-[#140710]/95 border border-[#F8C5D1]/35 p-6 sm:p-8 text-center shadow-[0_0_60px_rgba(248,197,209,0.25)] space-y-5">
            <div className="w-14 h-14 rounded-2xl mx-auto bg-gradient-to-br from-[#BDDEEE]/30 to-[#F8C5D1]/30 border border-white/20 flex items-center justify-center shadow-lg">
              <SparklesIcon className="w-7 h-7 text-[#F8C5D1]" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] tracking-[0.25em] uppercase text-[#BDDEEE] font-semibold">
                AETHERIA // 03 · CYBER PASTEL XMAS
              </p>
              <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-[#BDDEEE] to-[#F8C5D1] bg-clip-text text-transparent">
                BND☆Christmas Tree ☆
              </h2>
              <p className="text-xs sm:text-sm text-white/75 pt-1 leading-relaxed">
                點亮 7,550 顆夢幻幾何粒子與樹心應援手燈，並伴隨{' '}
                <span className="text-[#F8C5D1] font-semibold">
                  BOYNEXTDOOR - 123-78 (Carol Ver.)
                </span>{' '}
                原曲一起共度聖誕夜 ✨
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                onClick={handleEnterWithMusic}
                className="w-full py-3.5 px-6 rounded-2xl font-bold text-sm sm:text-base bg-gradient-to-r from-[#BDDEEE] via-[#F8C5D1] to-[#F3D078] text-[#140710] shadow-[0_0_30px_rgba(248,197,209,0.4)] hover:scale-[1.02] active:scale-[0.99] transition-transform flex items-center justify-center gap-2 cursor-pointer"
              >
                <Music className="w-5 h-5" />
                <span>開啟聖誕奇蹟與原曲播放</span>
              </button>
              <button
                type="button"
                onClick={() => audioUploadRef.current?.click()}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/15 border border-white/15 text-[#BDDEEE] transition-colors cursor-pointer"
              >
                或點此直接載入本機「123-78 (Carol Ver.).mp3」原曲檔
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 左上角：品牌標題與系統參數 */}
      <header className="fixed top-4 left-4 sm:top-6 sm:left-6 z-20 pointer-events-none space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full backdrop-blur-md bg-[#12060E]/75 border border-[#BDDEEE]/30 text-[10px] tracking-[0.2em] uppercase text-[#BDDEEE] font-semibold">
            <Cpu className="w-3.5 h-3.5 text-[#F8C5D1]" />
            <span>AETHERIA // 03 · 7,550 INSTANCES</span>
          </div>
          {isCloudSynced && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md bg-emerald-950/75 border border-emerald-400/35 text-[10px] tracking-wider text-emerald-300 font-semibold">
              <Globe className="w-3 h-3" />
              <span>全球訪客賀卡即時同步中</span>
            </div>
          )}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-wider bg-gradient-to-r from-white via-[#BDDEEE] to-[#F8C5D1] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(248,197,209,0.3)]">
          BND☆Christmas Tree ☆
        </h1>
        <p className="text-xs sm:text-sm text-white/80 max-w-xs font-medium drop-shadow">
          切換門門聖誕小樹的視角會有驚喜喔！⛄️
        </p>
      </header>

      {/* 右上角：BOYNEXTDOOR - 123-78 (Carol Ver.) 單曲循環背景音樂控制器 */}
      {hasEnteredExperience && (
        <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20 max-w-[260px] sm:max-w-xs flex flex-col items-end gap-2">
          <div className="w-full backdrop-blur-md bg-[#12060E]/80 border border-[#BDDEEE]/25 rounded-2xl px-3 py-2.5 shadow-[0_0_25px_rgba(189,222,238,0.12)] flex items-center gap-2.5">
            <div className="relative w-8 h-8 rounded-xl bg-gradient-to-br from-[#BDDEEE]/25 to-[#F8C5D1]/25 border border-white/15 flex items-center justify-center shrink-0">
              <Music
                className={`w-4 h-4 text-[#F8C5D1] ${isPlayingMusic ? 'animate-pulse' : 'opacity-60'}`}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[10px] tracking-wider uppercase text-[#BDDEEE] font-semibold truncate">
                {BGM_TRACK.artist} · ORIGINAL MP3
              </div>
              <div className="text-xs font-medium text-white truncate">
                {BGM_TRACK.title}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={toggleMusicPlayPause}
                title={isPlayingMusic ? '暫停音樂' : '播放音樂'}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                {isPlayingMusic ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={toggleMusicMute}
                title={isMutedMusic ? '取消靜音' : '靜音'}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 transition-colors cursor-pointer"
              >
                {isMutedMusic ? <VolumeX className="w-3.5 h-3.5 text-rose-300" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => audioUploadRef.current?.click()}
                title="載入本機 123-78 (Carol Ver.).mp3 原曲檔"
                className="px-2 py-1 rounded-lg bg-[#BDDEEE]/20 hover:bg-[#BDDEEE]/30 border border-[#BDDEEE]/40 text-[10px] font-semibold text-[#BDDEEE] transition-colors cursor-pointer"
              >
                載入MP3
              </button>
            </div>
          </div>

          {audioErrorHint && (
            <button
              onClick={() => audioUploadRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-[#140710]/90 border border-[#F8C5D1]/40 text-[11px] text-[#F8C5D1] hover:bg-[#F8C5D1]/15 transition-colors shadow-lg cursor-pointer text-right"
            >
              預覽環境未掛載實體檔，點此選取您的 MP3 原曲播放 🎵
            </button>
          )}
        </div>
      )}

      {/* 底部中央：主互動控制列 (聚攏/爆發、掛上賀卡、AI 手勢控制、重置視角) */}
      <nav className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 sm:gap-3 px-3 py-2 rounded-2xl backdrop-blur-xl bg-[#12060E]/85 border border-white/15 shadow-[0_10px_40px_rgba(0,0,0,0.65)] max-w-[96vw] overflow-x-auto">
        <button
          onClick={() => setTreeMode('TREE')}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
            treeMode === 'TREE'
              ? 'bg-gradient-to-r from-[#BDDEEE] to-[#93C5FD] text-[#0B1320] shadow-[0_0_20px_rgba(189,222,238,0.45)]'
              : 'bg-white/5 text-white/75 hover:bg-white/10'
          }`}
        >
          <TreePine className="w-4 h-4" />
          <span>聚攏</span>
        </button>

        <button
          onClick={() => setTreeMode('EXPLODE')}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
            treeMode === 'EXPLODE'
              ? 'bg-gradient-to-r from-[#F8C5D1] to-[#F472B6] text-[#1F0712] shadow-[0_0_20px_rgba(248,197,209,0.45)]'
              : 'bg-white/5 text-white/75 hover:bg-white/10'
          }`}
        >
          <SparklesIcon className="w-4 h-4" />
          <span>爆發</span>
        </button>

        <div className="w-px h-5 bg-white/15 shrink-0" />

        <button
          onClick={() => setIsComposerOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-gradient-to-r from-[#FCE38A]/25 to-[#F8C5D1]/25 hover:from-[#FCE38A]/35 hover:to-[#F8C5D1]/35 border border-[#F3D078]/40 text-[#FCE38A] transition-all cursor-pointer whitespace-nowrap"
        >
          <MailPlus className="w-4 h-4" />
          <span>掛上賀卡 ({cards.length})</span>
        </button>

        <button
          onClick={toggleHandTracking}
          disabled={handState.isLoading}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer whitespace-nowrap ${
            handState.isActive
              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.25)]'
              : 'bg-white/5 border-white/15 text-white/80 hover:bg-white/10'
          }`}
        >
          {handState.isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : handState.isActive ? (
            <CameraOff className="w-4 h-4" />
          ) : (
            <Camera className="w-4 h-4 text-[#BDDEEE]" />
          )}
          <span>{handState.isLoading ? '載入 AI...' : handState.isActive ? '關閉手勢' : 'AI 手勢'}</span>
        </button>

        <button
          onClick={handleResetView}
          title="重置視角"
          className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-white/75 transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </nav>

      {/* AI 手勢錯誤提示橫幅 */}
      {handState.error && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-950/90 border border-rose-500/40 text-xs text-rose-200 shadow-lg max-w-[90vw]">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{handState.error}</span>
          <button
            onClick={() => setHandState((prev) => ({ ...prev, error: null }))}
            className="ml-1 text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ====================================================================
          訪客自訂 3D 聖誕賀卡製作彈窗 (含照片放大、縮小、拖曳自由裁切)
         ==================================================================== */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl bg-[#140710]/95 border border-white/20 p-5 sm:p-6 shadow-[0_0_50px_rgba(248,197,209,0.2)] max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="w-5 h-5 text-[#F8C5D1]" />
                <h3 className="text-lg font-bold text-white">製作並懸掛聖誕賀卡</h3>
              </div>
              <button
                onClick={() => setIsComposerOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAndHangCard} className="space-y-4">
              {/* 1. 選擇賀卡金屬邊框顏色 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-white/75">選擇賀卡質感邊框</label>
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      background: CARD_THEMES[draftColor].swatchGradient,
                      color: CARD_THEMES[draftColor].textHex,
                    }}
                  >
                    已選：{CARD_THEMES[draftColor].label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(Object.keys(CARD_THEMES) as CardThemeColor[]).map((colorKey) => {
                    const item = CARD_THEMES[colorKey];
                    const active = draftColor === colorKey;
                    return (
                      <button
                        type="button"
                        key={colorKey}
                        onClick={() => setDraftColor(colorKey)}
                        className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? 'border-white bg-white/15 scale-[1.03] shadow-[0_0_15px_rgba(255,255,255,0.2)]'
                            : 'border-white/10 bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        <span
                          style={{ background: item.swatchGradient }}
                          className="w-7 h-7 rounded-full shadow-inner border border-white/60 block"
                        />
                        <span className="text-[11px] font-medium text-white/90">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 即時賀卡色彩外框預覽容器 */}
              <div
                className="p-2 rounded-2xl transition-all duration-300 shadow-lg"
                style={{ background: CARD_THEMES[draftColor].swatchGradient }}
              >
                <div
                  className="rounded-xl p-3 space-y-3 transition-colors duration-300"
                  style={{
                    backgroundColor: CARD_THEMES[draftColor].paperHex,
                    color: CARD_THEMES[draftColor].textHex,
                  }}
                >
                  {/* 2. 上方照片上傳與自由放大、縮小、拖曳裁切區 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        className="text-xs font-bold"
                        style={{ color: CARD_THEMES[draftColor].textHex }}
                      >
                        上方照片區 (可拖曳移動與縮放裁切)
                      </label>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                          backgroundColor: CARD_THEMES[draftColor].frameHex,
                          color: CARD_THEMES[draftColor].textHex,
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold hover:opacity-90 cursor-pointer shadow-sm"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{rawImageSrc ? '更換照片' : '上傳照片'}</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageFileChange}
                        className="hidden"
                      />
                    </div>

                    <div
                      ref={cropViewportRef}
                      onPointerDown={handleCropPointerDown}
                      onPointerMove={handleCropPointerMove}
                      onPointerUp={handleCropPointerUp}
                      onPointerCancel={handleCropPointerUp}
                      onWheel={(e) => {
                        if (!rawImageSrc) return;
                        e.preventDefault();
                        handleZoomChange(cropZoom + (e.deltaY < 0 ? 0.12 : -0.12));
                      }}
                      style={{
                        borderColor: CARD_THEMES[draftColor].accentHex,
                      }}
                      className={`relative w-full h-48 rounded-xl overflow-hidden border-2 border-dashed flex items-center justify-center bg-[#090307] ${
                        rawImageSrc
                          ? 'cursor-grab active:cursor-grabbing touch-none'
                          : 'hover:opacity-95 cursor-pointer'
                      }`}
                      onClick={() => {
                        if (!rawImageSrc) fileInputRef.current?.click();
                      }}
                    >
                      {rawImageSrc ? (
                        <>
                          <img
                            src={rawImageSrc}
                            alt="預覽裁切"
                            draggable={false}
                            style={{
                              transform: `translate(${cropOffset.x}px, ${cropOffset.y}px) scale(${cropZoom})`,
                              width:
                                rawImageSize.w / rawImageSize.h > 340 / 192 ? 'auto' : '100%',
                              height:
                                rawImageSize.w / rawImageSize.h > 340 / 192 ? '100%' : 'auto',
                            }}
                            className="max-w-none select-none pointer-events-none transition-transform duration-75"
                          />
                          <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/65 text-[10px] text-white/85 flex items-center gap-1 pointer-events-none">
                            <Move className="w-3 h-3 text-[#BDDEEE]" />
                            <span>拖曳調整構圖</span>
                          </div>
                        </>
                      ) : (
                        <div className="text-center space-y-1.5 p-4">
                          <ImagePlus className="w-7 h-7 mx-auto text-[#F8C5D1]" />
                          <p className="text-xs text-white/85 font-medium">點擊選擇要放上賀卡的照片</p>
                          <p className="text-[10px] text-white/55">
                            未上傳時將自動使用夢幻聖誕樹插畫
                          </p>
                        </div>
                      )}
                    </div>

                    {/* 縮放滑桿控制列 */}
                    {rawImageSrc && (
                      <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/10 border border-black/10">
                        <button
                          type="button"
                          onClick={() => handleZoomChange(cropZoom - 0.15)}
                          className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          step={0.05}
                          value={cropZoom}
                          onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                          className="flex-1 accent-slate-800 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleZoomChange(cropZoom + 0.15)}
                          className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                        <span className="text-[11px] font-mono opacity-80 w-10 text-right">
                          {cropZoom.toFixed(1)}x
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 3. 下方留言區域與署名 */}
                  <div className="space-y-1">
                    <label
                      className="text-xs font-bold"
                      style={{ color: CARD_THEMES[draftColor].textHex }}
                    >
                      下方聖誕祝福留言
                    </label>
                    <textarea
                      rows={3}
                      maxLength={90}
                      value={draftMessage}
                      onChange={(e) => setDraftMessage(e.target.value)}
                      placeholder="寫下你想對大家或偶像說的聖誕祝福..."
                      style={{
                        borderColor: CARD_THEMES[draftColor].accentHex,
                        color: CARD_THEMES[draftColor].textHex,
                      }}
                      className="w-full rounded-xl bg-white/80 border px-3 py-2 text-sm placeholder:opacity-45 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      className="text-xs font-bold"
                      style={{ color: CARD_THEMES[draftColor].textHex }}
                    >
                      你的署名 (選填)
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={draftAuthor}
                      onChange={(e) => setDraftAuthor(e.target.value)}
                      placeholder="例如：ONEDOOR / 你的暱稱"
                      style={{
                        borderColor: CARD_THEMES[draftColor].accentHex,
                        color: CARD_THEMES[draftColor].textHex,
                      }}
                      className="w-full rounded-xl bg-white/80 border px-3 py-2 text-sm placeholder:opacity-45 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmittingCard}
                style={{
                  background: CARD_THEMES[draftColor].swatchGradient,
                  color: CARD_THEMES[draftColor].textHex,
                }}
                className="w-full py-3 rounded-xl font-bold text-sm shadow-[0_0_25px_rgba(248,197,209,0.35)] hover:opacity-95 transition-opacity flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmittingCard ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>以「{CARD_THEMES[draftColor].label}」掛上 3D 聖誕樹</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          點擊樹上賀卡後的放大閱讀檢視彈窗
         ==================================================================== */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setSelectedCard(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl p-1.5 shadow-[0_0_50px_rgba(255,255,255,0.2)]"
            style={{
              background: `linear-gradient(135deg, ${CARD_THEMES[selectedCard.color].frameHex}, #FFFFFF, ${CARD_THEMES[selectedCard.color].frameDarkHex})`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="rounded-[20px] p-5 space-y-4 relative"
              style={{
                backgroundColor: CARD_THEMES[selectedCard.color].paperHex,
                color: CARD_THEMES[selectedCard.color].textHex,
              }}
            >
              <button
                onClick={() => setSelectedCard(null)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/10 hover:bg-black/20 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {selectedCard.imageUrl ? (
                <div className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-black/10 shadow-sm">
                  <img
                    src={selectedCard.imageUrl}
                    alt="賀卡照片"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-full h-36 rounded-xl bg-gradient-to-br from-[#1B0B1E] via-[#261738] to-[#122238] flex flex-col items-center justify-center text-white">
                  <TreePine className="w-8 h-8 text-[#F8C5D1] mb-1" />
                  <span className="text-xs tracking-widest font-bold">MERRY CHRISTMAS</span>
                </div>
              )}

              <div className="text-center space-y-2 pt-1">
                <p
                  className="text-[11px] font-bold tracking-[0.2em]"
                  style={{ color: CARD_THEMES[selectedCard.color].accentHex }}
                >
                  ✦ SEASON’S GREETINGS ✦
                </p>
                <p className="text-base font-semibold leading-relaxed whitespace-pre-wrap">
                  {selectedCard.message}
                </p>
                {selectedCard.author && (
                  <p
                    className="text-xs italic font-semibold text-right pt-2"
                    style={{ color: CARD_THEMES[selectedCard.color].frameDarkHex }}
                  >
                    — {selectedCard.author}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          4. 右下角：玻璃擬態相機預覽視窗 (水平鏡像 + 骨架追蹤繪製)
         ==================================================================== */}
      <aside
        className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-20 transition-all duration-500 ${
          handState.isActive || handState.isLoading
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        <div className="backdrop-blur-md bg-[#12060E]/80 border border-[#BDDEEE]/30 rounded-2xl p-2 shadow-[0_0_30px_rgba(189,222,238,0.18)] w-44 sm:w-56">
          {/* 預覽窗頂部狀態列 */}
          <div className="flex items-center justify-between px-1.5 pb-1.5 text-[10px] tracking-wider uppercase text-white/80">
            <span className="flex items-center gap-1.5">
              <Eye className="w-3 h-3 text-[#BDDEEE]" />
              <span>AI VISION</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                handState.handDetected
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : 'bg-white/10 text-white/50'
              }`}
            >
              {handState.handDetected ? 'TRACKING' : 'SCANNING'}
            </span>
          </div>

          {/* 鏡像視訊與骨架疊加畫布 */}
          <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-black/70 border border-white/10">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
              style={{ transform: 'scaleX(-1)' }}
            />
            <canvas
              ref={canvasOverlayRef}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ transform: 'scaleX(-1)' }}
            />

            {/* 掃描線科技裝飾 */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#BDDEEE]/5 via-transparent to-[#F8C5D1]/10" />
          </div>

          {/* 當前手勢辨識結果標籤 */}
          <div className="mt-1.5 px-1.5 flex items-center justify-between text-[11px]">
            <span className="text-white/50">GESTURE</span>
            <span
              className={`font-semibold tracking-wide ${
                handState.gesture === 'PINCH_GRAB'
                  ? 'text-[#BDDEEE]'
                  : handState.gesture === 'OPEN_HAND'
                  ? 'text-[#F8C5D1]'
                  : 'text-white/60'
              }`}
            >
              {handState.gesture === 'PINCH_GRAB'
                ? 'PINCH · TREE'
                : handState.gesture === 'OPEN_HAND'
                ? 'OPEN · EXPLODE'
                : 'READY'}
            </span>
          </div>
        </div>
      </aside>

      {/* ====================================================================
          5. 螢幕自訂發光手勢跟隨遊標 (跟隨食指指尖 Landmark 8)
         ==================================================================== */}
      {handState.isActive && handState.handDetected && (
        <div
          className="fixed z-30 pointer-events-none -translate-x-1/2 -translate-y-1/2 transition-transform duration-75 ease-out"
          style={{
            left: `${handState.cursorX * 100}%`,
            top: `${handState.cursorY * 100}%`,
          }}
        >
          {/* 外圈動態脈衝光環 */}
          <div
            className={`relative flex items-center justify-center w-11 h-11 rounded-full border-2 transition-all duration-200 ${
              handState.gesture === 'PINCH_GRAB'
                ? 'scale-75 border-[#BDDEEE] bg-[#BDDEEE]/20 shadow-[0_0_25px_#BDDEEE]'
                : handState.gesture === 'OPEN_HAND'
                ? 'scale-125 border-[#F8C5D1] bg-[#F8C5D1]/20 shadow-[0_0_30px_#F8C5D1]'
                : 'scale-100 border-white/70 bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.5)]'
            }`}
          >
            {/* 中心精準光點 */}
            <div className="w-2 h-2 rounded-full bg-white shadow-[0_0_8px_#FFFFFF]" />
          </div>

          {/* 遊標旁懸浮狀態徽章 */}
          <div className="mt-1.5 px-2 py-0.5 rounded-full backdrop-blur-md bg-[#12060E]/85 border border-white/20 text-[10px] font-semibold tracking-wider text-center whitespace-nowrap shadow-lg">
            {handState.gesture === 'PINCH_GRAB' ? (
              <span className="text-[#BDDEEE]">PINCH / TREE</span>
            ) : handState.gesture === 'OPEN_HAND' ? (
              <span className="text-[#F8C5D1]">OPEN / EXPLODE</span>
            ) : (
              <span className="text-white/80">HAND ACTIVE</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;