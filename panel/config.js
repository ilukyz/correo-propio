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

// 2) Tu Gmail: el único que va a poder entrar al panel
//    (tiene que ser el mismo que pongas en firestore.rules)
export const CORREO_ADMIN = "tucorreo@gmail.com";

// 3) Nombre que se ve arriba del panel
export const NOMBRE_PANEL = "Mi Correo";
