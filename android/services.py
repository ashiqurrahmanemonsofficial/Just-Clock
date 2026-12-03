# android/services.py
from android import mActivity
from jnius import autoclass, PythonJavaClass, java_method
from kivy.clock import Clock
import time

Intent = autoclass('android.content.Intent')
Context = autoclass('android.content.Context')
PendingIntent = autoclass('android.app.PendingIntent')
AlarmManager = autoclass('android.app.AlarmManager')
RingtoneManager = autoclass('android.media.RingtoneManager')

def set_alarm(hour, minute):
    # Calculate trigger time in milliseconds
    import datetime
    now = datetime.datetime.now()
    target = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if target <= now:
        target += datetime.timedelta(days=1)
    trigger_time = int(target.timestamp() * 1000)

    # Intent to trigger the alarm receiver (you need to define a BroadcastReceiver in Java/Kotlin or via Python)
    intent = Intent(mActivity, mActivity.getClass()) # Simplified for example
    pending_intent = PendingIntent.getActivity(mActivity, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT)

    alarm_manager = mActivity.getSystemService(Context.ALARM_SERVICE)
    # Use setExactAndAllowWhileIdle for reliable delivery
    alarm_manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger_time, pending_intent)
    print(f"Alarm set for {target}")
