"""Camera capture via OpenCV. Explicit-call only; callers must confirm first."""
from __future__ import annotations


class CameraError(RuntimeError):
    pass


def capture_photo(index: int = 0) -> bytes:
    """Capture one JPEG frame. Raises CameraError if unavailable/denied."""
    try:
        import cv2
    except ImportError as exc:
        raise CameraError("OpenCV is not installed; camera capture unavailable.") from exc
    cam = cv2.VideoCapture(index)
    try:
        if not cam.isOpened():
            raise CameraError(
                "Camera unavailable. Grant camera permission (System Settings > Privacy & Security > Camera) "
                "and ensure no other app is using it."
            )
        ok, frame = cam.read()
        if not ok or frame is None:
            raise CameraError("Camera opened but returned no frame.")
        ok, encoded = cv2.imencode(".jpg", frame)
        if not ok:
            raise CameraError("Failed to encode captured frame.")
        return encoded.tobytes()
    finally:
        cam.release()
