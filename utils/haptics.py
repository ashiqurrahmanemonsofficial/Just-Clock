# utils/haptics.py
from jnius import autoclass, cast
from android import mActivity

Context = autoclass('android.content.Context')
Vibrator = autoclass('android.os.Vibrator')
VibrationEffect = autoclass('android.os.VibrationEffect')

class Haptics:
    def __init__(self):
        try:
            vibrator_service = mActivity.getSystemService(Context.VIBRATOR_SERVICE)
            self.vibrator = cast('android.os.Vibrator', vibrator_service)
        except Exception as e:
            print(f"Vibration service not available: {e}")
            self.vibrator = None

    def vibrate_light(self):
        if self.vibrator and self.vibrator.hasVibrator():
            if hasattr(VibrationEffect, 'createOneShot'):
                self.vibrator.vibrate(VibrationEffect.createOneShot(50, VibrationEffect.DEFAULT_AMPLITUDE))
            else:
                self.vibrator.vibrate(50)

    def vibrate_heavy(self):
        if self.vibrator and self.vibrator.hasVibrator():
            if hasattr(VibrationEffect, 'createOneShot'):
                self.vibrator.vibrate(VibrationEffect.createOneShot(200, VibrationEffect.DEFAULT_AMPLITUDE))
            else:
                self.vibrator.vibrate(200)
