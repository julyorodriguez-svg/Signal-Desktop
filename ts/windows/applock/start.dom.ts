// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import '../sandboxedInit.dom.ts';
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
    changeDescription: {
      pin: 'Enter your current PIN. Leave the new one empty to keep it.',
      password:
        'Enter your current password. Leave the new one empty to keep it.',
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
    osAuthLabel: 'Also unlock with Windows Hello (face or fingerprint)',
    osAuthHint: 'Windows also accepts the PIN of your Windows account there.',
    useOsAuth: 'Use Windows Hello',
    osAuthPrompt: 'Unlock the app',
    osAuthWaiting: 'Waiting for Windows Hello…',
    osAuthFailed: {
      pin: 'Windows Hello did not verify you. Use your PIN.',
      password: 'Windows Hello did not verify you. Use your password.',
    } satisfies ByKindType,
    osAuthUnavailable: 'Windows Hello is not available on this computer.',
    timeout: 'Lock after minutes of inactivity (0 = never)',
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
    changeDescription: {
      pin: 'Introduce tu PIN actual. Deja el nuevo vacío para conservarlo.',
      password:
        'Introduce tu contraseña actual. Deja la nueva vacía para conservarla.',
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
    osAuthLabel: 'Desbloquear también con Windows Hello (rostro o huella)',
    osAuthHint: 'Ahí Windows también acepta el PIN de tu cuenta de Windows.',
    useOsAuth: 'Usar Windows Hello',
    osAuthPrompt: 'Desbloquear la aplicación',
    osAuthWaiting: 'Esperando a Windows Hello…',
    osAuthFailed: {
      pin: 'Windows Hello no te ha verificado. Usa tu PIN.',
      password: 'Windows Hello no te ha verificado. Usa tu contraseña.',
    } satisfies ByKindType,
    osAuthUnavailable: 'Windows Hello no está disponible en este equipo.',
    timeout: 'Bloquear tras minutos de inactividad (0 = nunca)',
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
const osAuthButton = byId<HTMLButtonElement>('os-auth');
const kindRow = byId('kind-row');
const kindPinInput = byId<HTMLInputElement>('kind-pin');
const kindPasswordInput = byId<HTMLInputElement>('kind-password');
const newRow = byId('new-row');
const newLabel = byId('new-label');
const newInput = byId<HTMLInputElement>('new');
const confirmRow = byId('confirm-row');
const confirmLabel = byId('confirm-label');
const confirmInput = byId<HTMLInputElement>('confirm');
const osAuthRow = byId('os-auth-row');
const osAuthCheckbox = byId<HTMLInputElement>('os-auth-enabled');
const timeoutRow = byId('timeout-row');
const timeoutInput = byId<HTMLInputElement>('timeout');
const messageBox = byId('message');
const toggleButton = byId<HTMLButtonElement>('toggle');
const submitButton = byId<HTMLButtonElement>('submit');

byId('kind-legend').textContent = t.kindLegend;
byId('os-auth-label').textContent = t.osAuthLabel;
byId('os-auth-hint').textContent = t.osAuthHint;
byId('timeout-label').textContent = t.timeout;
osAuthButton.textContent = t.useOsAuth;

type ViewType = 'setup' | 'unlock' | 'change';

let state: AppLockStateType = {
  mode: 'unlock',
  retryAfterMs: 0,
  timeoutMinutes: 0,
  secretKind: 'pin',
  minLength: { pin: 4, password: 8 },
  osAuthAvailable: false,
  osAuthEnabled: false,
};
let view: ViewType = 'unlock';
// The kind picked for the new secret in the setup and settings views
let selectedKind: AppLockSecretKindType = 'pin';
let busy = false;
let osAuthBusy = false;
let retryAt = 0;
let retryTimer: ReturnType<typeof setInterval> | undefined;

function canUseOsAuth(): boolean {
  return view === 'unlock' && state.osAuthEnabled && state.osAuthAvailable;
}

function setInputMode(input: HTMLInputElement, kind: AppLockSecretKindType) {
  // oxlint-disable-next-line no-param-reassign
  input.inputMode = kind === 'pin' ? 'numeric' : 'text';
}

function render(): void {
  const isEditing = view !== 'unlock';

  title.textContent = t[`${view}Title`];
  if (view === 'setup') {
    description.textContent = t.setupDescription;
  } else if (view === 'unlock') {
    description.textContent = t.unlockDescription[state.secretKind];
  } else {
    description.textContent = t.changeDescription[state.secretKind];
  }

  currentRow.hidden = view === 'setup';
  currentLabel.textContent =
    view === 'change'
      ? t.currentSecret[state.secretKind]
      : t.secret[state.secretKind];
  setInputMode(currentInput, state.secretKind);

  osAuthButton.hidden = !canUseOsAuth();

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

  // Stays visible while enabled, so it can be turned off even if the OS no
  // longer offers it.
  osAuthRow.hidden =
    !isEditing || !(state.osAuthAvailable || state.osAuthEnabled);

  timeoutRow.hidden = !isEditing;

  submitButton.textContent = view === 'unlock' ? t.unlock : t.save;
  toggleButton.hidden = view === 'setup';
  toggleButton.textContent =
    view === 'change' ? t.hideSettings : t.showSettings;

  updateDisabled();
}

function updateDisabled(): void {
  // Setting up is never throttled; everything else checks the current secret
  const throttled = view !== 'setup' && retryAt > Date.now();
  submitButton.disabled = busy || throttled;
  osAuthButton.disabled = osAuthBusy;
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

  if (result.reason === 'os-auth-failed') {
    showMessage(t.osAuthFailed[state.secretKind]);
    return;
  }
  if (result.reason === 'os-auth-unavailable') {
    showMessage(t.osAuthUnavailable);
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
    osAuth: !osAuthRow.hidden && osAuthCheckbox.checked,
  };
  if (view === 'setup') {
    return window.AppLock.setup(settings);
  }
  return window.AppLock.change(currentInput.value, settings);
}

// The secret stays usable while the OS dialog is open, so this neither sets
// `busy` nor disables the form.
async function unlockWithOsAuth(): Promise<void> {
  if (osAuthBusy || !canUseOsAuth()) {
    return;
  }

  osAuthBusy = true;
  updateDisabled();
  if (retryAt <= Date.now()) {
    showMessage(t.osAuthWaiting, 'info');
  }
  try {
    const result = await window.AppLock.unlockWithOsAuth(t.osAuthPrompt);
    // On success the main process closes this window.
    if (!result.ok) {
      handleFailure(result);
    }
  } catch {
    showMessage(t.failed);
  } finally {
    osAuthBusy = false;
    updateDisabled();
  }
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

osAuthButton.addEventListener('click', () => {
  void unlockWithOsAuth();
});

function onKindChange(): void {
  selectedKind = kindPasswordInput.checked ? 'password' : 'pin';
  newInput.value = '';
  confirmInput.value = '';
  render();
}
kindPinInput.addEventListener('change', onKindChange);
kindPasswordInput.addEventListener('change', onKindChange);

function resetEditFields(): void {
  selectedKind = state.secretKind;
  newInput.value = '';
  confirmInput.value = '';
  osAuthCheckbox.checked = state.osAuthEnabled;
  timeoutInput.value = String(state.timeoutMinutes);
}

toggleButton.addEventListener('click', () => {
  view = view === 'change' ? 'unlock' : 'change';
  resetEditFields();
  if (retryAt <= Date.now()) {
    showMessage('');
  }
  render();
  currentInput.focus();
});

// Keeps the window as tall as the page, whichever view is showing
async function fitWindow(): Promise<void> {
  try {
    await window.AppLock.resize(Math.ceil(form.getBoundingClientRect().height));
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

  // Offer OS verification right away, but only once the user is actually at
  // this window: it may have been opened in the background by a timeout.
  if (canUseOsAuth()) {
    if (document.hasFocus()) {
      void unlockWithOsAuth();
    } else {
      window.addEventListener(
        'focus',
        () => {
          void unlockWithOsAuth();
        },
        { once: true }
      );
    }
  }
}

void init();
