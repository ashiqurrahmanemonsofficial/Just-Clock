# main.py
from kivy.app import App
from kivy.uix.screenmanager import ScreenManager, Screen
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.floatlayout import FloatLayout
from kivy.uix.button import Button
from kivy.uix.label import Label
from kivy.animation import Animation
from kivy.clock import Clock

class MainScreen(Screen):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.layout = BoxLayout(orientation='vertical')
        
        # Top Bar
        top_bar = BoxLayout(size_hint_y=0.1)
        top_bar.add_widget(Label(text="Clock", font_size=20))
        self.settings_btn = Button(text="⋮", size_hint_x=0.2)
        top_bar.add_widget(self.settings_btn)
        self.layout.add_widget(top_bar)
        
        # Screen Manager for Tabs
        self.sm = ScreenManager()
        self.sm.add_widget(AlarmScreen(name='alarm'))
        self.sm.add_widget(StopwatchScreen(name='stopwatch'))
        self.sm.add_widget(TimerScreen(name='timer'))
        self.sm.add_widget(WidgetsScreen(name='widgets'))
        self.layout.add_widget(self.sm)
        
        # Bottom Tab Bar
        self.tab_bar = BoxLayout(size_hint_y=0.1, spacing=10)
        self.tabs = ['alarm', 'stopwatch', 'timer', 'widgets']
        for tab in self.tabs:
            btn = Button(text=tab.capitalize(), background_color=(0,0,0,0))
            btn.bind(on_press=lambda x, t=tab: self.switch_tab(t))
            self.tab_bar.add_widget(btn)
        
        # Floating Plus Button (FAB)
        self.fab = Button(text="+", size_hint=(0.15, 0.15), pos_hint={'right': 0.95, 'y': 0.15},
                          background_color=(0.2, 0.6, 1, 1))
        self.fab.bind(on_press=self.on_fab_press)
        
        # Animation for FAB
        self.fab_anim = Animation(size_hint=(0.2, 0.2), duration=0.2) + Animation(size_hint=(0.15, 0.15), duration=0.2)
        
        root_layout = FloatLayout()
        root_layout.add_widget(self.layout)
        root_layout.add_widget(self.fab)
        self.add_widget(root_layout)

    def switch_tab(self, tab_name):
        self.sm.current = tab_name
        if tab_name == 'widgets':
            # Hide FAB with animation
            Animation(opacity=0, duration=0.2).start(self.fab)
        else:
            Animation(opacity=1, duration=0.2).start(self.fab)

    def on_fab_press(self, instance):
        instance.size_hint = (0.2, 0.2)
        Animation(size_hint=(0.15, 0.15), duration=0.2).start(instance)
        # Add new item logic here (e.g., new alarm)
        print("New item added!")

# Import Screens
from screens.alarm import AlarmScreen
from screens.stopwatch import StopwatchScreen
from screens.timer import TimerScreen
from screens.widgets import WidgetsScreen
from screens.settings import SettingsScreen

class ClockApp(App):
    def build(self):
        self.sm = ScreenManager()
        self.sm.add_widget(MainScreen(name='main'))
        self.sm.add_widget(SettingsScreen(name='settings'))
        # Bind settings button to switch to settings screen
        main_screen = self.sm.get_screen('main')
        main_screen.settings_btn.bind(on_press=lambda x: setattr(self.sm, 'current', 'settings'))
        return self.sm

if __name__ == '__main__':
    ClockApp().run()
