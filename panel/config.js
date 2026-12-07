// ==========================================================
//  CONFIGURACIÓN DEL PANEL — editá solo este archivo
// ==========================================================

// 1) Pegá acá el firebaseConfig de tu proyecto
//    (Firebase → ⚙️ Configuración del proyecto → Tus apps → Web)
export const firebaseConfig = {
  apiKey: "PEGAR_AQUI",
  authDomain: "PEGAR_AQUI.firebaseapp.com",
  projectId: "PEGAR_AQUI",
  storageBucket: "PEGAR_AQUI.appspot.com",
  messagingSenderId: "PEGAR_AQUI",
  appId: "PEGAR_AQUI",
};

// 2) Nombre que se ve arriba del panel
export const NOMBRE_PANEL = "Mi Correo";

// Quién puede entrar NO se configura acá: lo deciden las reglas de Firestore
// con tu UID. Si entrás y no tenés acceso, el panel te muestra tu UID para copiarlo.
