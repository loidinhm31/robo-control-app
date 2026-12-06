/**
 * ITelemetryService - Receiving telemetry data from the rover
 */

import type {
  RoverTelemetry,
  ArmTelemetry,
  TrackingTelemetry,
  ResourceSnapshot,
  SpeechTranscription,
} from "../../../shared/types";

export interface ITelemetryService {
  /**
   * Subscribe to rover position/velocity telemetry
   * @returns Unsubscribe function
   */
  onRoverTelemetry(callback: (data: RoverTelemetry) => void): () => void;

  /**
   * Subscribe to arm joint telemetry
   * @returns Unsubscribe function
   */
  onArmTelemetry(callback: (data: ArmTelemetry) => void): () => void;

  /**
   * Subscribe to visual servo/tracking telemetry
   * @returns Unsubscribe function
   */
  onServoTelemetry(callback: (data: TrackingTelemetry) => void): () => void;

  /**
   * Subscribe to resource monitoring snapshots
   * @returns Unsubscribe function
   */
  onResourceSnapshot(callback: (data: ResourceSnapshot) => void): () => void;

  /**
   * Subscribe to speech transcription results
   * @returns Unsubscribe function
   */
  onTranscription(callback: (data: SpeechTranscription) => void): () => void;
}
