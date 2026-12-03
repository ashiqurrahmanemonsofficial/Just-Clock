# utils/audio_manager.py
from jnius import autoclass
from android import mActivity

RingtoneManager = autoclass('android.media.RingtoneManager')
Uri = autoclass('android.net.Uri')

def get_custom_ringtone(filename):
    # Assuming filename is in res/raw/custom_alarm.mp3
    res_id = mActivity.getResources().getIdentifier(filename, "raw", mActivity.getPackageName())
    uri = Uri.parse(f"android.resource://{mActivity.getPackageName()}/{res_id}")
    return uri

def play_alarm(uri):
    ringtone = RingtoneManager.getRingtone(mActivity, uri)
    ringtone.play()
