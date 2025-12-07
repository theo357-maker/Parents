// sw.js - Service Worker optimisé pour notifications temps réel
const APP_VERSION = '2.2.0';
const CACHE_NAME = `colombe-cache-v${APP_VERSION}`;

// Fichiers à mettre en cache pour le fonctionnement offline
const STATIC_CACHE_URLS = [
  '/',
  '.index.html',
  '.manifest.json',
  'icon-72x72.png',
  'icon-96x96.png',
  'icon-128x128.png',
  'icon-144x144.png',
  'icon-152x152.png',
  'icon-192x192.png',
  'icon-384x384.png',
  'icon-512x512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.28/jspdf.plugin.autotable.min.js',
  'https://www.gstatic.com/firebasejs/8.10.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/8.10.1/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/8.10.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/8.10.1/firebase-storage.js',
  'https://www.gstatic.com/firebasejs/8.10.1/firebase-messaging.js'
];

// Importer Firebase dans le Service Worker
importScripts('https://www.gstatic.com/firebasejs/9.22.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.1/firebase-messaging-compat.js');

// Configuration Firebase
const firebaseConfig = {
  apiKey: "AIzaSyBn7VIddclO7KtrXb5sibCr9SjVLjOy-qI",
  authDomain: "theo1d.firebaseapp.com",
  projectId: "theo1d",
  storageBucket: "theo1d.firebasestorage.app",
  messagingSenderId: "269629842962",
  appId: "1:269629842962:web:a80a12b04448fe1e595acb",
  measurementId: "G-TNSG1XFMDZ"
};

// Initialiser Firebase dans le Service Worker
try {
  firebase.initializeApp(firebaseConfig);
  console.log('[SW] Firebase initialisé');
} catch (error) {
  console.error('[SW] Erreur Firebase:', error);
}

// Initialiser Firebase Messaging
let messaging = null;
if (firebase.messaging.isSupported()) {
  messaging = firebase.messaging();
  console.log('[SW] Firebase Messaging prêt');
}

// === GESTION DES BADGES ===
async function updateBadgeCount(count) {
  if ('setAppBadge' in navigator) {
    try {
      await navigator.setAppBadge(count);
      console.log(`[SW] Badge mis à jour: ${count}`);
    } catch (error) {
      console.error('[SW] Erreur badge:', error);
    }
  }
}

// === SYSTÈME DE SYNCHRONISATION EN ARRIÈRE-PLAN ===
self.addEventListener('sync', (event) => {
  console.log('[SW] Synchronisation:', event.tag);
  
  if (event.tag === 'check-new-data') {
    event.waitUntil(checkNewDataInBackground());
  }
});

// Vérifier les nouvelles données en arrière-plan
async function checkNewDataInBackground() {
  console.log('[SW] Vérification des nouvelles données en arrière-plan');
  
  try {
    // Récupérer les données parent sauvegardées
    const db = await openParentDB();
    const parentData = await getParentData(db);
    
    if (!parentData) {
      console.log('[SW] Aucune donnée parent trouvée');
      return;
    }
    
    // Simuler une vérification de nouvelles données
    // Dans la réalité, vous feriez une requête à votre API
    const hasNewData = await simulateDataCheck(parentData);
    
    if (hasNewData) {
      // Montrer une notification
      await self.registration.showNotification('Nouvelles données disponibles', {
        body: 'Connectez-vous pour voir les mises à jour',
        icon: 'icon-192x192.png',
        badge: 'icon-72x72.png',
        tag: 'new-data',
        requireInteraction: true,
        vibrate: [200, 100, 200]
      });
      
      // Mettre à jour le badge
      await updateBadgeCount(1);
    }
    
  } catch (error) {
    console.error('[SW] Erreur vérification données:', error);
  }
}

// === GESTION DES NOTIFICATIONS PUSH OPTIMISÉE ===
if (messaging) {
  // Handler pour les messages en arrière-plan
  messaging.onBackgroundMessage(async (payload) => {
    console.log('[SW] 📨 Message reçu en arrière-plan:', payload);
    
    // Récupérer le nombre actuel de notifications non lues
    let unreadCount = await getUnreadNotificationCount();
    unreadCount += 1;
    
    // Sauvegarder le nouveau compte
    await saveUnreadNotificationCount(unreadCount);
    
    // Préparer les options de notification
    const notificationOptions = {
      body: payload.notification?.body || 'Nouvelle mise à jour',
      icon: 'icon-192x192.png',
      badge: 'icon-72x72.png',
      data: payload.data || {},
      tag: `notification_${Date.now()}`,
      requireInteraction: true,
      vibrate: [200, 100, 200, 100, 200],
      silent: false,
      timestamp: Date.now(),
      actions: [
        {
          action: 'view',
          title: 'Voir',
          icon: 'icon-72x72.png'
        },
        {
          action: 'dismiss',
          title: 'Ignorer',
          icon: 'icon-72x72.png'
        }
      ]
    };
    
    // Afficher la notification
    await self.registration.showNotification(
      payload.notification?.title || 'Espace Parent',
      notificationOptions
    );
    
    // Mettre à jour le badge
    await updateBadgeCount(unreadCount);
    
    // Synchroniser avec les autres onglets
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'NOTIFICATION_RECEIVED',
        count: unreadCount,
        data: payload.data
      });
    });
    
    console.log(`[SW] Notification affichée. Total non lu: ${unreadCount}`);
  });
}

// === GESTION DES CLIQUES SUR LES NOTIFICATIONS ===
self.addEventListener('notificationclick', async (event) => {
  console.log('[SW] Notification cliquée:', event.action);
  
  const notification = event.notification;
  const action = event.action;
  const data = notification.data || {};
  
  // Fermer la notification
  notification.close();
  
  // Gérer les différentes actions
  switch (action) {
    case 'view':
      // Réduire le compte de notifications non lues
      await decrementUnreadCount();
      
      // Ouvrir l'application sur la page appropriée
      event.waitUntil(openApp(data));
      break;
      
    case 'dismiss':
      // Réduire le compte quand l'utilisateur ignore
      await decrementUnreadCount();
      break;
      
    default:
      // Clic sur la notification (pas sur un bouton)
      await decrementUnreadCount();
      event.waitUntil(openApp(data));
      break;
  }
});

// Fonction pour ouvrir l'application sur la bonne page
async function openApp(data) {
  const clients = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true
  });
  
  const targetUrl = data.page ? `index.html#${data.page}` : 'index.html';
  
  // Chercher un onglet existant
  for (const client of clients) {
    if (client.url.includes(self.location.origin)) {
      // Envoyer les données de notification
      client.postMessage({
        type: 'NAVIGATE_TO_NOTIFICATION',
        page: data.page,
        data: data
      });
      
      // Focus et naviguer
      await client.focus();
      return client.navigate(targetUrl);
    }
  }
  
  // Ouvrir un nouvel onglet si aucun n'existe
  return self.clients.openWindow(targetUrl);
}

// === GESTION DES MESSAGES DE L'APPLICATION ===
self.addEventListener('message', async (event) => {
  const { type, data } = event.data || {};
  
  switch (type) {
    case 'REGISTER_SYNC':
      // Enregistrer une synchronisation périodique
      await registerPeriodicSync();
      break;
      
    case 'CLEAR_NOTIFICATIONS':
      // Effacer toutes les notifications
      await clearAllNotifications();
      break;
      
    case 'UPDATE_BADGE':
      // Mettre à jour le badge manuellement
      await updateBadgeCount(data.count || 0);
      break;
      
    case 'GET_UNREAD_COUNT':
      // Récupérer le compte de notifications non lues
      const count = await getUnreadNotificationCount();
      event.ports[0].postMessage({ count });
      break;
      
    case 'TEST_BACKGROUND_NOTIFICATION':
      // Tester une notification en arrière-plan
      await self.registration.showNotification('Test en arrière-plan', {
        body: 'Cette notification vient du Service Worker',
        icon: 'icon-192x192.png',
        badge: 'icon-72x72.png',
        tag: 'test',
        requireInteraction: true
      });
      await updateBadgeCount(1);
      break;
  }
});

// === FONCTIONS UTILITAIRES ===
async function registerPeriodicSync() {
  if ('periodicSync' in self.registration) {
    try {
      await self.registration.periodicSync.register('check-new-data', {
        minInterval: 30 * 60 * 1000, // 30 minutes minimum
      });
      console.log('[SW] Synchronisation périodique enregistrée');
    } catch (error) {
      console.error('[SW] Erreur enregistrement sync périodique:', error);
    }
  }
}

async function getUnreadNotificationCount() {
  try {
    const result = await self.registration.getNotifications();
    return result.filter(n => !n.data?.read).length;
  } catch (error) {
    console.error('[SW] Erreur comptage notifications:', error);
    return 0;
  }
}

async function saveUnreadNotificationCount(count) {
  try {
    const db = await openParentDB();
    const transaction = db.transaction(['notifications'], 'readwrite');
    const store = transaction.objectStore('notifications');
    
    await store.put({ 
      id: 'unread_count', 
      count: count,
      updatedAt: Date.now() 
    });
  } catch (error) {
    console.error('[SW] Erreur sauvegarde compte:', error);
  }
}

async function decrementUnreadCount() {
  const currentCount = await getUnreadNotificationCount();
  const newCount = Math.max(0, currentCount - 1);
  
  await saveUnreadNotificationCount(newCount);
  await updateBadgeCount(newCount);
}

async function clearAllNotifications() {
  const notifications = await self.registration.getNotifications();
  notifications.forEach(notification => notification.close());
  
  await saveUnreadNotificationCount(0);
  await updateBadgeCount(0);
  
  console.log('[SW] Toutes les notifications effacées');
}

async function openParentDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ParentAppDB', 2);
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      
      if (!db.objectStoreNames.contains('parent')) {
        db.createObjectStore('parent', { keyPath: 'id' });
      }
      
      if (!db.objectStoreNames.contains('notifications')) {
        db.createObjectStore('notifications', { keyPath: 'id' });
      }
      
      if (!db.objectStoreNames.contains('cached_data')) {
        db.createObjectStore('cached_data', { keyPath: 'type' });
      }
    };
    
    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error);
  });
}

async function getParentData(db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['parent'], 'readonly');
    const store = transaction.objectStore('parent');
    const request = store.get('currentParent');
    
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function simulateDataCheck(parentData) {
  // Simulation - dans la réalité, vous feriez une requête API
  return Math.random() > 0.7; // 30% de chance d'avoir de nouvelles données
}

// === INSTALLATION ET ACTIVATION ===
self.addEventListener('install', (event) => {
  console.log(`✅ Service Worker installé - Version ${APP_VERSION}`);
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      clearOldCaches(),
      initializeNotificationSystem()
    ])
  );
});

async function clearOldCaches() {
  const cacheNames = await caches.keys();
  return Promise.all(
    cacheNames.map(cacheName => {
      if (cacheName !== CACHE_NAME) {
        console.log('[SW] Suppression ancien cache:', cacheName);
        return caches.delete(cacheName);
      }
    })
  );
}

async function initializeNotificationSystem() {
  // Initialiser le badge à 0
  await updateBadgeCount(0);
  
  // Enregistrer la synchronisation périodique
  await registerPeriodicSync();
  
  console.log('[SW] Système de notifications initialisé');
}

// === GESTION DU CACHE (simplifiée) ===
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  
  if (event.request.method !== 'GET') return;
  
  if (url.pathname.includes('/api/')) {
    event.respondWith(networkFirst(event.request));
  } else {
    event.respondWith(cacheFirst(event.request));
  }
});

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    return response;
  } catch (error) {
    return caches.match(request);
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  return cached || fetch(request);
}

console.log('[SW] Service Worker optimisé chargé');