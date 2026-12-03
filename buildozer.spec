[app]
# ... other settings
android.permissions = VIBRATE, FOREGROUND_SERVICE, SCHEDULE_EXACT_ALARM, WAKE_LOCK

# Add service
android.services = android.services:MyForegroundService
