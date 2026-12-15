/** GPS e notificações pelas APIs do navegador. */

export async function getCurrentPositionSafe() {
  if (!('geolocation' in navigator)) {
    throw new Error('Este navegador não tem GPS disponível.');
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
  if (!('Notification' in window)) return false;
  const res = await Notification.requestPermission();
  return res === 'granted';
}

export async function sendFloodNotification(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    // No celular, notificação de página precisa passar pelo service worker
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body });
    else new Notification(title, { body });
  } catch {
    // Sem notificação: o alerta continua visível no app
  }
}
