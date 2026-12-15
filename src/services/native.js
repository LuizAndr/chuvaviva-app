import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';

export const isNativePlatform = Capacitor.isNativePlatform();

export async function initNativeChrome() {
  if (!isNativePlatform) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0f766e' });
  } catch {
    // Safe ignore if status bar plugin unavailable
  }
}

export async function getCurrentPositionSafe() {
  if (isNativePlatform) {
    const perms = await Geolocation.requestPermissions();
    if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
      throw new Error('Permissão de GPS negada no Android.');
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 10000
    });
    return { lat: pos.coords.latitude, lon: pos.coords.longitude };
  }

  if (!('geolocation' in navigator)) {
    throw new Error('Geolocalização não suportada neste navegador.');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => reject(new Error('Permissão de localização negada.')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

export async function requestAlertPermissions() {
  if (isNativePlatform) {
    const res = await LocalNotifications.requestPermissions();
    return res.display === 'granted';
  }
  if (!('Notification' in window)) return false;
  const res = await Notification.requestPermission();
  return res === 'granted';
}

export async function sendFloodNotification(title, body) {
  if (isNativePlatform) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Math.random() * 100000),
            title,
            body,
            schedule: { at: new Date(Date.now() + 400) }
          }
        ]
      });
    } catch {
      // Ignore notification failure
    }
    return;
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}
