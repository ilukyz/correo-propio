// ==========================================================
//  CONFIGURACIÓN DEL PANEL — editá solo este archivo
// ==========================================================

// 1) Pegá acá el firebaseConfig de tu proyecto
//    (Firebase → ⚙️ Configuración del proyecto → Tus apps → Web)
export const firebaseConfig = {
  apiKey: "AIzaSyDX8ODH_A847xUQfvvZjDG3Loila4SSSKE",
  authDomain: "mi-correo-aa27a.firebaseapp.com",
  projectId: "mi-correo-aa27a",
  storageBucket: "mi-correo-aa27a.firebasestorage.app",
  messagingSenderId: "574172494271",
  appId: "1:574172494271:web:247689ca5508500c95490a",
};

// 2) Nombre que se ve arriba del panel
export const NOMBRE_PANEL = "Mi Correo";

// Quién puede entrar NO se configura acá: lo deciden las reglas de Firestore
// con tu UID. Si entrás y no tenés acceso, el panel te muestra tu UID para copiarlo.
