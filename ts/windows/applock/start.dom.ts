// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import '../sandboxedInit.dom.ts';
import { getNewsTopicNames, NEWS_TOPIC_COLORS } from '../news/strings.std.ts';
import {
  DEFAULT_NEWS_SETTINGS,
  NEWS_MAX_TOPICS,
  NEWS_REFRESH_MINUTES,
  NEWS_TOPIC_IDS,
} from '../news/types.std.ts';
import type { NewsTopicIdType } from '../news/types.std.ts';
import { APP_LOCK_ICON_IDS } from './icons.std.ts';
import type { AppLockIconIdType } from './icons.std.ts';
import { APP_LOCK_FACE_MAX_SAMPLES } from './types.std.ts';
import type { FaceCamera } from './face.dom.ts';
import type {
  AppLockApiType,
  AppLockResultType,
  AppLockSecretKindType,
  AppLockStateType,
} from './types.std.ts';

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface Window {
    AppLock: AppLockApiType;
  }
}

type ByKindType = Readonly<Record<AppLockSecretKindType, string>>;
type ByIconType = Readonly<Record<AppLockIconIdType, string>>;

// These strings live here rather than in _locales so that the fork stays
// easy to rebase onto upstream.
const STRINGS = {
  en: {
    unlockTitle: 'App locked',
    unlockDescription: {
      pin: 'Enter your PIN to open the app.',
      password: 'Enter your password to open the app.',
    } satisfies ByKindType,
    setupTitle: 'Set up the lock',
    setupDescription:
      'You will need this every time you open the app on this computer.',
    changeTitle: 'Lock settings',
    authTitle: 'Lock settings',
    authDescription: {
      pin: 'Enter your PIN to open the lock settings.',
      password: 'Enter your password to open the lock settings.',
    } satisfies ByKindType,
    changeDescription: {
      pin: 'Leave the new PIN empty to keep the current one.',
      password: 'Leave the new password empty to keep the current one.',
    } satisfies ByKindType,
    secret: { pin: 'PIN', password: 'Password' } satisfies ByKindType,
    currentSecret: {
      pin: 'Current PIN',
      password: 'Current password',
    } satisfies ByKindType,
    newSecret: {
      pin: 'New PIN',
      password: 'New password',
    } satisfies ByKindType,
    confirmSecret: {
      pin: 'Repeat PIN',
      password: 'Repeat password',
    } satisfies ByKindType,
    kindLegend: 'Unlock with',
    kindPin: (min: number) => `PIN (numbers only, at least ${min})`,
    kindPassword: (min: number) => `Password (at least ${min} characters)`,
    faceSetupLabel: 'Set up face unlock next',
    faceSetupHint: 'The camera recognizes you so you can skip typing.',
    faceLink: 'Face unlock…',
    faceTitle: 'Face unlock',
    faceDescriptionSetup:
      'Register your face to unlock by looking at the camera. You can also ' +
      'skip this step.',
    faceDescription: 'Register your face again or remove it.',
    faceHint:
      'Less secure than your PIN or password: a good photo of you could ' +
      'unlock the app. Your face data never leaves this computer.',
    faceEnroll: 'Register my face',
    faceEnrollAgain: 'Register again',
    faceRemove: 'Remove my face',
    faceUseCamera: 'Use the camera',
    faceStarting: 'Starting the camera…',
    faceLook: 'Look at the camera…',
    faceMany: 'Only one person can be in front of the camera.',
    faceFar: 'Move closer to the camera.',
    faceCapturing: (done: number, total: number) =>
      `Hold still… ${done}/${total}`,
    faceCaptured: 'Face captured.',
    faceEnrolled: 'A face is registered.',
    faceNotEnrolled: 'No face registered.',
    faceWillRemove: 'The registered face will be removed.',
    faceNothingToSave: 'Register your face first.',
    faceNoMatch: 'Face not recognized…',
    faceTimeout: 'No face recognized.',
    faceEnrollTimeout: 'The face could not be captured. Try with more light.',
    faceLocked: {
      pin: 'Too many unrecognized faces. Use your PIN.',
      password: 'Too many unrecognized faces. Use your password.',
    } satisfies ByKindType,
    faceCameraError:
      'The camera could not be used. Check that it is connected, not in use ' +
      'and allowed in the Windows privacy settings.',
    faceUnavailable: 'Face unlock is not available in this build.',
    timeout: 'Lock after minutes of inactivity (0 = never)',
    iconTitle: 'Choose an icon',
    iconDescriptionSetup:
      'It is used for the window, the taskbar and the system tray. You can ' +
      'change it later from the lock settings.',
    iconDescription: 'Choose the new icon.',
    iconHint: 'Windows shortcuts can take a while to show the new icon.',
    iconLink: 'Change icon…',
    iconNames: {
      bars: 'Bar chart',
      trend: 'Trend',
      donut: 'Pie chart',
      coin: 'Coin',
      wallet: 'Wallet',
      calculator: 'Calculator',
      bank: 'Bank',
      card: 'Card',
      sheet: 'Spreadsheet',
      safe: 'Safe',
      receipt: 'Receipt',
      briefcase: 'Briefcase',
    } satisfies ByIconType,
    newsTitle: 'News widget',
    newsDescription: 'It opens with a right click on the tray icon.',
    newsEnabled: 'Show the news widget',
    newsTopics: (count: number, max: number) => `Topics: ${count} of ${max}`,
    newsTopicsFull: (max: number) =>
      `You can pick up to ${max} topics. Remove one first.`,
    newsNoTopics: 'Pick at least one topic for the news widget.',
    newsRefresh: 'Update every',
    newsMinutes: (minutes: number) => `${minutes} minutes`,
    continue: 'Continue',
    unlock: 'Unlock',
    save: 'Save',
    showSettings: 'Lock settings',
    hideSettings: 'Back',
    wrongSecret: {
      pin: 'Wrong PIN.',
      password: 'Wrong password.',
    } satisfies ByKindType,
    tooShort: {
      pin: (min: number) => `The PIN needs at least ${min} digits.`,
      password: (min: number) =>
        `The password needs at least ${min} characters.`,
    },
    pinDigitsOnly: 'The PIN can only contain numbers.',
    mismatch: {
      pin: 'The two PINs do not match.',
      password: 'The two passwords do not match.',
    } satisfies ByKindType,
    needNewSecret: {
      pin: 'Enter the new PIN to switch to a PIN.',
      password: 'Enter the new password to switch to a password.',
    } satisfies ByKindType,
    badTimeout: 'Enter a number of minutes between 0 and 1440.',
    throttled: (seconds: number) =>
      `Too many attempts. Try again in ${seconds} s.`,
    failed: 'Something went wrong. Try again.',
  },
  es: {
    unlockTitle: 'Aplicación bloqueada',
    unlockDescription: {
      pin: 'Introduce tu PIN para abrir la aplicación.',
      password: 'Introduce tu contraseña para abrir la aplicación.',
    } satisfies ByKindType,
    setupTitle: 'Configura el bloqueo',
    setupDescription:
      'Lo necesitarás cada vez que abras la aplicación en este ordenador.',
    changeTitle: 'Ajustes de bloqueo',
    authTitle: 'Ajustes de bloqueo',
    authDescription: {
      pin: 'Introduce tu PIN para acceder a los ajustes de bloqueo.',
      password:
        'Introduce tu contraseña para acceder a los ajustes de bloqueo.',
    } satisfies ByKindType,
    changeDescription: {
      pin: 'Deja el PIN nuevo vacío para conservar el actual.',
      password: 'Deja la contraseña nueva vacía para conservar la actual.',
    } satisfies ByKindType,
    secret: { pin: 'PIN', password: 'Contraseña' } satisfies ByKindType,
    currentSecret: {
      pin: 'PIN actual',
      password: 'Contraseña actual',
    } satisfies ByKindType,
    newSecret: {
      pin: 'PIN nuevo',
      password: 'Contraseña nueva',
    } satisfies ByKindType,
    confirmSecret: {
      pin: 'Repite el PIN',
      password: 'Repite la contraseña',
    } satisfies ByKindType,
    kindLegend: 'Desbloquear con',
    kindPin: (min: number) => `PIN (solo números, mínimo ${min})`,
    kindPassword: (min: number) => `Contraseña (mínimo ${min} caracteres)`,
    faceSetupLabel: 'Configurar a continuación el desbloqueo facial',
    faceSetupHint: 'La cámara te reconoce y te ahorra escribir.',
    faceLink: 'Desbloqueo facial…',
    faceTitle: 'Desbloqueo facial',
    faceDescriptionSetup:
      'Registra tu rostro para desbloquear mirando a la cámara. También ' +
      'puedes omitir este paso.',
    faceDescription: 'Registra tu rostro de nuevo o elimínalo.',
    faceHint:
      'Es menos seguro que tu PIN o contraseña: una buena foto tuya podría ' +
      'desbloquear la aplicación. Los datos de tu rostro no salen de este ' +
      'ordenador.',
    faceEnroll: 'Registrar mi rostro',
    faceEnrollAgain: 'Repetir el registro',
    faceRemove: 'Eliminar mi rostro',
    faceUseCamera: 'Usar la cámara',
    faceStarting: 'Iniciando la cámara…',
    faceLook: 'Mira a la cámara…',
    faceMany: 'Solo puede haber una persona delante de la cámara.',
    faceFar: 'Acércate a la cámara.',
    faceCapturing: (done: number, total: number) =>
      `No te muevas… ${done}/${total}`,
    faceCaptured: 'Rostro capturado.',
    faceEnrolled: 'Hay un rostro registrado.',
    faceNotEnrolled: 'No hay ningún rostro registrado.',
    faceWillRemove: 'Se eliminará el rostro registrado.',
    faceNothingToSave: 'Registra antes tu rostro.',
    faceNoMatch: 'No reconozco el rostro…',
    faceTimeout: 'No se ha reconocido ningún rostro.',
    faceEnrollTimeout:
      'No se ha podido capturar el rostro. Prueba con más luz.',
    faceLocked: {
      pin: 'Demasiados rostros no reconocidos. Usa tu PIN.',
      password: 'Demasiados rostros no reconocidos. Usa tu contraseña.',
    } satisfies ByKindType,
    faceCameraError:
      'No se ha podido usar la cámara. Comprueba que está conectada, que no ' +
      'la usa otra aplicación y que está permitida en la privacidad de ' +
      'Windows.',
    faceUnavailable: 'El desbloqueo facial no está disponible en esta versión.',
    timeout: 'Bloquear tras minutos de inactividad (0 = nunca)',
    iconTitle: 'Elige un icono',
    iconDescriptionSetup:
      'Se usa en la ventana, la barra de tareas y la bandeja del sistema. ' +
      'Puedes cambiarlo más adelante desde los ajustes de bloqueo.',
    iconDescription: 'Elige el icono nuevo.',
    iconHint:
      'Los accesos directos de Windows pueden tardar en mostrar el icono nuevo.',
    iconLink: 'Cambiar icono…',
    iconNames: {
      bars: 'Gráfico de barras',
      trend: 'Tendencia',
      donut: 'Gráfico circular',
      coin: 'Moneda',
      wallet: 'Cartera',
      calculator: 'Calculadora',
      bank: 'Banco',
      card: 'Tarjeta',
      sheet: 'Hoja de cálculo',
      safe: 'Caja fuerte',
      receipt: 'Recibo',
      briefcase: 'Maletín',
    } satisfies ByIconType,
    newsTitle: 'Widget de noticias',
    newsDescription: 'Se abre con el botón derecho en el icono de la bandeja.',
    newsEnabled: 'Mostrar el widget de noticias',
    newsTopics: (count: number, max: number) => `Temáticas: ${count} de ${max}`,
    newsTopicsFull: (max: number) =>
      `Puedes elegir hasta ${max} temáticas. Quita una antes.`,
    newsNoTopics: 'Elige al menos una temática para el widget de noticias.',
    newsRefresh: 'Actualizar cada',
    newsMinutes: (minutes: number) => `${minutes} minutos`,
    continue: 'Continuar',
    unlock: 'Desbloquear',
    save: 'Guardar',
    showSettings: 'Ajustes de bloqueo',
    hideSettings: 'Volver',
    wrongSecret: {
      pin: 'PIN incorrecto.',
      password: 'Contraseña incorrecta.',
    } satisfies ByKindType,
    tooShort: {
      pin: (min: number) => `El PIN necesita al menos ${min} cifras.`,
      password: (min: number) =>
        `La contraseña necesita al menos ${min} caracteres.`,
    },
    pinDigitsOnly: 'El PIN solo puede contener números.',
    mismatch: {
      pin: 'Los dos PIN no coinciden.',
      password: 'Las dos contraseñas no coinciden.',
    } satisfies ByKindType,
    needNewSecret: {
      pin: 'Introduce el PIN nuevo para cambiar a PIN.',
      password: 'Introduce la contraseña nueva para cambiar a contraseña.',
    } satisfies ByKindType,
    badTimeout: 'Introduce un número de minutos entre 0 y 1440.',
    throttled: (seconds: number) =>
      `Demasiados intentos. Vuelve a probar en ${seconds} s.`,
    failed: 'Algo ha fallado. Vuelve a intentarlo.',
  },
};

const locale = window.SignalContext.getResolvedMessagesLocale();
const t = locale.toLowerCase().startsWith('es') ? STRINGS.es : STRINGS.en;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

const form = byId<HTMLFormElement>('lock');
const title = byId('title');
const description = byId('description');
const currentRow = byId('current-row');
const currentLabel = byId('current-label');
const currentInput = byId<HTMLInputElement>('current');
const facePanel = byId('face-panel');
const faceVideo = byId<HTMLVideoElement>('face-video');
const faceStatus = byId('face-status');
const faceButton = byId<HTMLButtonElement>('face-button');
const faceRemoveButton = byId<HTMLButtonElement>('face-remove');
const faceHint = byId('face-hint');
const faceLink = byId<HTMLButtonElement>('face-link');
const kindRow = byId('kind-row');
const kindPinInput = byId<HTMLInputElement>('kind-pin');
const kindPasswordInput = byId<HTMLInputElement>('kind-password');
const newRow = byId('new-row');
const newLabel = byId('new-label');
const newInput = byId<HTMLInputElement>('new');
const confirmRow = byId('confirm-row');
const confirmLabel = byId('confirm-label');
const confirmInput = byId<HTMLInputElement>('confirm');
const faceSetupRow = byId('face-setup-row');
const faceSetupCheckbox = byId<HTMLInputElement>('face-setup');
const timeoutRow = byId('timeout-row');
const timeoutInput = byId<HTMLInputElement>('timeout');
const iconLink = byId<HTMLButtonElement>('icon-link');
const iconGrid = byId('icon-grid');
const iconHint = byId('icon-hint');
const newsColumn = byId('news-column');
const newsEnabledInput = byId<HTMLInputElement>('news-enabled');
const newsTopicsLabel = byId('news-topics-label');
const newsTopicsGroup = byId('news-topics');
const newsRefreshSelect = byId<HTMLSelectElement>('news-refresh');
const messageBox = byId('message');
const toggleButton = byId<HTMLButtonElement>('toggle');
const submitButton = byId<HTMLButtonElement>('submit');

byId('kind-legend').textContent = t.kindLegend;
byId('face-setup-label').textContent = t.faceSetupLabel;
byId('face-setup-hint').textContent = t.faceSetupHint;
faceLink.textContent = t.faceLink;
faceHint.textContent = t.faceHint;
faceRemoveButton.textContent = t.faceRemove;
byId('timeout-label').textContent = t.timeout;
iconLink.textContent = t.iconLink;
iconHint.textContent = t.iconHint;
byId('news-title').textContent = t.newsTitle;
byId('news-description').textContent = t.newsDescription;
byId('news-enabled-label').textContent = t.newsEnabled;
byId('news-refresh-label').textContent = t.newsRefresh;

// 'face' and 'icon' follow 'setup' as its next steps, and are reachable from
// 'change'
// 'auth' asks for the secret before the settings ('change') open
type ViewType = 'setup' | 'unlock' | 'auth' | 'change' | 'face' | 'icon';

let state: AppLockStateType = {
  mode: 'unlock',
  retryAfterMs: 0,
  timeoutMinutes: 0,
  secretKind: 'pin',
  minLength: { pin: 4, password: 8 },
  faceAvailable: false,
  faceEnrolled: false,
  faceLocked: false,
  iconId: 'bars',
  news: DEFAULT_NEWS_SETTINGS,
};
let view: ViewType = 'unlock';
// Right after setting up, the face is registered and the icon is picked
// without entering the secret
let afterSetup = false;
let selectedIcon: AppLockIconIdType = state.iconId;
let selectedTopics: ReadonlyArray<NewsTopicIdType> = state.news.topics;
// The kind picked for the new secret in the setup and settings views
let selectedKind: AppLockSecretKindType = 'pin';
let busy = false;

const FACE_SAMPLES = 5;
const FACE_SAMPLE_INTERVAL_MS = 600;
const FACE_FRAME_INTERVAL_MS = 150;
// Samples of one registration further apart than this are not the same face
const FACE_SAMPLE_MAX_DISTANCE = 0.5;
const FACE_UNLOCK_TIMEOUT_MS = 20 * 1000;
const FACE_ENROLL_TIMEOUT_MS = 40 * 1000;

let faceCamera: FaceCamera | undefined;
// Bumped to stop whatever is using the camera
let faceRun = 0;
let faceActive = false;
// What the face view will save: new samples, or the removal of the old ones
let faceSamples: Array<Array<number>> | undefined;
let faceRemoval = false;
let retryAt = 0;
let retryTimer: ReturnType<typeof setInterval> | undefined;

function canUseFace(): boolean {
  return (
    view === 'unlock' &&
    state.faceAvailable &&
    state.faceEnrolled &&
    !state.faceLocked
  );
}

function setInputMode(input: HTMLInputElement, kind: AppLockSecretKindType) {
  // oxlint-disable-next-line no-param-reassign
  input.inputMode = kind === 'pin' ? 'numeric' : 'text';
}

const iconOptions = new Map<AppLockIconIdType, HTMLButtonElement>();

function addIconOption(id: AppLockIconIdType): void {
  const option = document.createElement('button');
  option.type = 'button';
  option.setAttribute('role', 'radio');
  option.setAttribute('aria-label', t.iconNames[id]);
  option.title = t.iconNames[id];

  const image = document.createElement('img');
  image.src = `images/applock-icons/${id}/app-256.png`;
  image.alt = '';
  option.append(image);

  option.addEventListener('click', () => {
    selectedIcon = id;
    render();
  });
  iconOptions.set(id, option);
  iconGrid.append(option);
}
APP_LOCK_ICON_IDS.forEach(addIconOption);

const topicNames = getNewsTopicNames(locale);
const topicOptions = new Map<NewsTopicIdType, HTMLButtonElement>();

function addTopicOption(id: NewsTopicIdType): void {
  const option = document.createElement('button');
  option.type = 'button';
  option.textContent = topicNames[id];
  option.style.setProperty('--topic', NEWS_TOPIC_COLORS[id]);
  option.addEventListener('click', () => {
    if (selectedTopics.includes(id)) {
      selectedTopics = selectedTopics.filter(topic => topic !== id);
    } else if (selectedTopics.length >= NEWS_MAX_TOPICS) {
      showMessage(t.newsTopicsFull(NEWS_MAX_TOPICS));
      return;
    } else {
      selectedTopics = [...selectedTopics, id];
    }
    showMessage('');
    render();
  });
  topicOptions.set(id, option);
  newsTopicsGroup.append(option);
}
NEWS_TOPIC_IDS.forEach(addTopicOption);

for (const minutes of NEWS_REFRESH_MINUTES) {
  newsRefreshSelect.append(new Option(t.newsMinutes(minutes), String(minutes)));
}

function needsCurrentSecret(): boolean {
  return view === 'unlock' || view === 'auth';
}

function render(): void {
  const isEditing = view === 'setup' || view === 'change';

  title.textContent = t[`${view}Title`];
  if (view === 'setup') {
    description.textContent = t.setupDescription;
  } else if (view === 'unlock') {
    description.textContent = t.unlockDescription[state.secretKind];
  } else if (view === 'auth') {
    description.textContent = t.authDescription[state.secretKind];
  } else if (view === 'change') {
    description.textContent = t.changeDescription[state.secretKind];
  } else if (view === 'face') {
    description.textContent = afterSetup
      ? t.faceDescriptionSetup
      : t.faceDescription;
  } else if (afterSetup) {
    description.textContent = t.iconDescriptionSetup;
  } else {
    description.textContent = t.iconDescription;
  }

  currentRow.hidden = !needsCurrentSecret();
  currentLabel.textContent =
    view === 'unlock'
      ? t.secret[state.secretKind]
      : t.currentSecret[state.secretKind];
  setInputMode(currentInput, state.secretKind);

  // The camera image only shows while the camera is in use
  facePanel.hidden = !(faceActive || view === 'face');
  faceVideo.hidden = !faceActive;
  if (view === 'face') {
    faceButton.hidden = !state.faceAvailable;
    faceButton.textContent =
      state.faceEnrolled || faceSamples ? t.faceEnrollAgain : t.faceEnroll;
    if (!faceActive) {
      faceStatus.textContent = getFaceSummary();
    }
  } else {
    faceButton.hidden = !canUseFace() || faceActive;
    faceButton.textContent = t.faceUseCamera;
  }
  faceRemoveButton.hidden =
    view !== 'face' || !state.faceEnrolled || faceRemoval || faceActive;
  faceHint.hidden = view !== 'face';

  kindRow.hidden = !isEditing;
  byId('kind-pin-label').textContent = t.kindPin(state.minLength.pin);
  byId('kind-password-label').textContent = t.kindPassword(
    state.minLength.password
  );
  kindPinInput.checked = selectedKind === 'pin';
  kindPasswordInput.checked = selectedKind === 'password';

  newRow.hidden = !isEditing;
  newLabel.textContent =
    view === 'setup' ? t.secret[selectedKind] : t.newSecret[selectedKind];
  setInputMode(newInput, selectedKind);

  confirmRow.hidden = !isEditing;
  confirmLabel.textContent = t.confirmSecret[selectedKind];
  setInputMode(confirmInput, selectedKind);

  faceSetupRow.hidden = view !== 'setup' || !state.faceAvailable;

  timeoutRow.hidden = !isEditing;
  iconLink.hidden = view !== 'change';
  // Stays reachable while a face is registered, so that it can be removed
  faceLink.hidden =
    view !== 'change' || !(state.faceAvailable || state.faceEnrolled);

  iconGrid.hidden = view !== 'icon';
  iconHint.hidden = view !== 'icon';
  for (const [id, option] of iconOptions) {
    option.setAttribute('aria-checked', String(id === selectedIcon));
  }

  newsColumn.hidden = view !== 'change';
  newsTopicsLabel.textContent = t.newsTopics(
    selectedTopics.length,
    NEWS_MAX_TOPICS
  );
  newsRefreshSelect.disabled = !newsEnabledInput.checked;
  for (const [id, option] of topicOptions) {
    option.setAttribute('aria-pressed', String(selectedTopics.includes(id)));
    option.disabled = !newsEnabledInput.checked;
  }

  if (view === 'unlock') {
    submitButton.textContent = t.unlock;
  } else if (afterSetup) {
    submitButton.textContent = t.continue;
  } else {
    submitButton.textContent = t.save;
  }
  // Setting up only moves forward
  toggleButton.hidden = view === 'setup' || afterSetup;
  toggleButton.textContent =
    view === 'unlock' ? t.showSettings : t.hideSettings;

  updateDisabled();
  // Switching to two columns may not change the height, which is what the
  // observer looks at
  void fitWindow();
}

function updateDisabled(): void {
  // Only what checks the current secret is throttled
  const throttled = needsCurrentSecret() && retryAt > Date.now();
  submitButton.disabled = busy || throttled;
}

function getFaceSummary(): string {
  if (!state.faceAvailable) {
    return t.faceUnavailable;
  }
  if (faceSamples) {
    return t.faceCaptured;
  }
  if (faceRemoval) {
    return t.faceWillRemove;
  }
  return state.faceEnrolled ? t.faceEnrolled : t.faceNotEnrolled;
}

function showMessage(text: string, kind: 'error' | 'info' = 'error'): void {
  messageBox.textContent = text;
  messageBox.dataset.kind = kind;
}

function startThrottle(retryAfterMs: number): void {
  retryAt = Date.now() + retryAfterMs;
  if (retryTimer != null) {
    clearInterval(retryTimer);
  }

  const tick = () => {
    const remaining = retryAt - Date.now();
    if (remaining <= 0) {
      if (retryTimer != null) {
        clearInterval(retryTimer);
        retryTimer = undefined;
      }
      showMessage('');
    } else {
      showMessage(t.throttled(Math.ceil(remaining / 1000)));
    }
    updateDisabled();
  };

  retryTimer = setInterval(tick, 1000);
  tick();
}

function handleFailure(result: AppLockResultType): void {
  if (result.ok) {
    return;
  }

  if (result.reason === 'face-unavailable') {
    showMessage(t.faceUnavailable);
    return;
  }

  if (result.reason === 'wrong-secret' || result.reason === 'throttled') {
    currentInput.value = '';
    currentInput.focus();
  }

  if (result.retryAfterMs > 0) {
    startThrottle(result.retryAfterMs);
  } else if (result.reason === 'wrong-secret') {
    showMessage(t.wrongSecret[state.secretKind]);
  } else {
    showMessage(t.failed);
  }
}

function readTimeout(): number | undefined {
  const value = Number(timeoutInput.value);
  if (
    timeoutInput.value.trim() === '' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 1440
  ) {
    return undefined;
  }
  return value;
}

async function submit(): Promise<AppLockResultType | undefined> {
  if (view === 'unlock') {
    return window.AppLock.unlock(currentInput.value);
  }
  if (view === 'auth') {
    const result = await window.AppLock.openSettings(currentInput.value);
    if (result.ok) {
      currentInput.value = '';
      showView('change');
    }
    return result;
  }
  if (view === 'face') {
    return submitFace();
  }
  if (view === 'icon') {
    return window.AppLock.setIcon(selectedIcon);
  }

  const timeoutMinutes = readTimeout();
  if (timeoutMinutes == null) {
    showMessage(t.badTimeout);
    return undefined;
  }

  const secret = newInput.value;
  if (secret === '' && view === 'change') {
    // Keeping the current secret, which is only possible within its kind
    if (selectedKind !== state.secretKind) {
      showMessage(t.needNewSecret[selectedKind]);
      return undefined;
    }
  } else {
    const minLength = state.minLength[selectedKind];
    if (secret.length < minLength) {
      showMessage(t.tooShort[selectedKind](minLength));
      return undefined;
    }
    if (selectedKind === 'pin' && !/^[0-9]+$/.test(secret)) {
      showMessage(t.pinDigitsOnly);
      return undefined;
    }
    if (secret !== confirmInput.value) {
      showMessage(t.mismatch[selectedKind]);
      return undefined;
    }
  }

  const settings = {
    secretKind: selectedKind,
    secret,
    timeoutMinutes,
  };
  if (view === 'change') {
    // The widget needs a topic even if it is off, to turn it on later
    if (newsEnabledInput.checked && selectedTopics.length === 0) {
      showMessage(t.newsNoTopics);
      return undefined;
    }
    return window.AppLock.change({
      ...settings,
      news: {
        enabled: newsEnabledInput.checked,
        topics: selectedTopics.length > 0 ? selectedTopics : state.news.topics,
        refreshMinutes: Number(newsRefreshSelect.value),
      },
    });
  }

  const result = await window.AppLock.setup(settings);
  if (result.ok) {
    // The lock is in place; the same window now offers the face and the icons
    state = {
      ...state,
      mode: 'unlock',
      secretKind: settings.secretKind,
      timeoutMinutes: settings.timeoutMinutes,
    };
    afterSetup = true;
    selectedIcon = state.iconId;
    view = !faceSetupRow.hidden && faceSetupCheckbox.checked ? 'face' : 'icon';
    render();
  }
  return result;
}

async function submitFace(): Promise<AppLockResultType | undefined> {
  stopFace();
  if (!faceSamples && !faceRemoval) {
    if (afterSetup) {
      // Skipped
      view = 'icon';
      render();
    } else {
      showMessage(t.faceNothingToSave);
    }
    return undefined;
  }

  const result = await window.AppLock.setFace(faceSamples ?? null);
  // From the settings, the main process closes this window on success
  if (result.ok && afterSetup) {
    state = { ...state, faceEnrolled: faceSamples != null };
    view = 'icon';
    render();
  }
  return result;
}

function stopFace(): void {
  faceRun += 1;
  faceActive = false;
  faceCamera?.stop();
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

// Turns the camera on and feeds what it sees to `onFrame` until that returns
// true, the time runs out (`onTimeout`) or something else takes the camera.
// The rest of the window stays usable meanwhile.
async function runFace(
  timeoutMs: number,
  onFrame: (
    frame: Awaited<ReturnType<FaceCamera['read']>>,
    distance: (a: ReadonlyArray<number>, b: ReadonlyArray<number>) => number
  ) => Promise<boolean>,
  onTimeout: () => void
): Promise<void> {
  stopFace();
  const run = faceRun;
  faceActive = true;
  faceStatus.textContent = t.faceStarting;
  render();

  try {
    const { FaceCamera: Camera, faceDistance } = await import('./face.dom.ts');
    faceCamera ??= new Camera(window.AppLock, faceVideo);
    const camera = faceCamera;
    await camera.start();
    if (run !== faceRun) {
      return;
    }
    faceStatus.textContent = t.faceLook;

    const deadline = Date.now() + timeoutMs;
    while (run === faceRun) {
      if (Date.now() > deadline) {
        onTimeout();
        break;
      }
      // oxlint-disable-next-line no-await-in-loop
      const frame = await camera.read();
      if (run !== faceRun) {
        return;
      }
      if (frame.kind === 'many') {
        faceStatus.textContent = t.faceMany;
      } else if (frame.kind === 'far') {
        faceStatus.textContent = t.faceFar;
      } else if (frame.kind === 'none') {
        faceStatus.textContent = t.faceLook;
      }
      // oxlint-disable-next-line no-await-in-loop
      if (await onFrame(frame, faceDistance)) {
        break;
      }
      // oxlint-disable-next-line no-await-in-loop
      await sleep(FACE_FRAME_INTERVAL_MS);
    }
  } catch {
    if (run === faceRun) {
      showMessage(t.faceCameraError);
    }
  } finally {
    if (run === faceRun) {
      stopFace();
      render();
    }
  }
}

async function unlockWithFace(): Promise<void> {
  if (faceActive || !canUseFace()) {
    return;
  }
  await runFace(
    FACE_UNLOCK_TIMEOUT_MS,
    async frame => {
      if (frame.kind !== 'face') {
        return false;
      }
      const result = await window.AppLock.unlockWithFace(frame.descriptor);
      // On success the main process closes this window.
      if (result.ok) {
        return true;
      }
      if (result.reason === 'face-again') {
        faceStatus.textContent = t.faceLook;
        return false;
      }
      if (result.reason === 'face-no-match') {
        faceStatus.textContent = t.faceNoMatch;
        return false;
      }
      if (result.reason === 'face-locked') {
        state = { ...state, faceLocked: true };
        showMessage(t.faceLocked[state.secretKind]);
      } else {
        handleFailure(result);
      }
      return true;
    },
    () => {
      if (retryAt <= Date.now()) {
        showMessage(t.faceTimeout, 'info');
      }
    }
  );
}

async function enrollFace(): Promise<void> {
  const samples = new Array<Array<number>>();
  let lastSampleAt = 0;
  showMessage('');
  await runFace(
    FACE_ENROLL_TIMEOUT_MS,
    async (frame, distance) => {
      if (frame.kind !== 'face') {
        return false;
      }
      const [first] = samples;
      if (
        first &&
        distance(first, frame.descriptor) > FACE_SAMPLE_MAX_DISTANCE
      ) {
        // Somebody else, or a bad image: start over
        samples.length = 0;
      }
      if (Date.now() - lastSampleAt >= FACE_SAMPLE_INTERVAL_MS) {
        samples.push(frame.descriptor);
        lastSampleAt = Date.now();
      }
      faceStatus.textContent = t.faceCapturing(samples.length, FACE_SAMPLES);
      if (samples.length < FACE_SAMPLES) {
        return false;
      }
      faceSamples = samples.slice(0, APP_LOCK_FACE_MAX_SAMPLES);
      faceRemoval = false;
      return true;
    },
    () => showMessage(t.faceEnrollTimeout)
  );
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (submitButton.disabled) {
    return;
  }

  void (async () => {
    busy = true;
    updateDisabled();
    showMessage('');
    try {
      const result = await submit();
      // On success the main process closes this window.
      if (result && !result.ok) {
        handleFailure(result);
      }
    } catch {
      showMessage(t.failed);
    } finally {
      busy = false;
      updateDisabled();
    }
  })();
});

faceButton.addEventListener('click', () => {
  void (view === 'face' ? enrollFace() : unlockWithFace());
});

faceRemoveButton.addEventListener('click', () => {
  faceSamples = undefined;
  faceRemoval = true;
  render();
});

function onKindChange(): void {
  selectedKind = kindPasswordInput.checked ? 'password' : 'pin';
  newInput.value = '';
  confirmInput.value = '';
  render();
}
kindPinInput.addEventListener('change', onKindChange);
kindPasswordInput.addEventListener('change', onKindChange);
newsEnabledInput.addEventListener('change', render);

function resetEditFields(): void {
  selectedKind = state.secretKind;
  newInput.value = '';
  confirmInput.value = '';
  faceSamples = undefined;
  faceRemoval = false;
  timeoutInput.value = String(state.timeoutMinutes);
  selectedIcon = state.iconId;
  newsEnabledInput.checked = state.news.enabled;
  newsRefreshSelect.value = String(state.news.refreshMinutes);
  selectedTopics = state.news.topics;
}

function showView(next: ViewType): void {
  stopFace();
  view = next;
  resetEditFields();
  if (retryAt <= Date.now()) {
    showMessage('');
  }
  render();
  currentInput.focus();
}

toggleButton.addEventListener('click', () => {
  if (view === 'unlock') {
    // The settings only open once the secret has been entered
    showView('auth');
  } else if (view === 'face' || view === 'icon') {
    showView('change');
  } else {
    if (view === 'change') {
      void window.AppLock.closeSettings();
    }
    showView('unlock');
  }
});

iconLink.addEventListener('click', () => {
  showView('icon');
});

faceLink.addEventListener('click', () => {
  showView('face');
});

// Keeps the window as tall as the page, whichever view is showing
async function fitWindow(): Promise<void> {
  try {
    await window.AppLock.resize(
      Math.ceil(form.getBoundingClientRect().height),
      view === 'change'
    );
  } catch {
    // The page scrolls if the window can't be resized
  }
}
new ResizeObserver(() => {
  void fitWindow();
}).observe(form);

async function init(): Promise<void> {
  state = await window.AppLock.getState();
  view = state.mode;
  resetEditFields();
  render();
  if (state.retryAfterMs > 0) {
    startThrottle(state.retryAfterMs);
  }
  (view === 'setup' ? newInput : currentInput).focus();

  // Look for the face right away, but only once the user is actually at
  // this window: it may have been opened in the background by a timeout.
  if (canUseFace()) {
    if (document.hasFocus()) {
      void unlockWithFace();
    } else {
      window.addEventListener(
        'focus',
        () => {
          void unlockWithFace();
        },
        { once: true }
      );
    }
  }
}

void init();
