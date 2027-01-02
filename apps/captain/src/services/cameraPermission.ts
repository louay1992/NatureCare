// What the phone allows of the camera, without opening it.
import { Camera } from "expo-camera";

export const cameraPermission = async (): Promise<string | null> => (await Camera.getCameraPermissionsAsync()).status;
/** The phone's own question. It is put only while it was never asked. */
export const askCamera = async (): Promise<string | null> => (await Camera.requestCameraPermissionsAsync()).status;
