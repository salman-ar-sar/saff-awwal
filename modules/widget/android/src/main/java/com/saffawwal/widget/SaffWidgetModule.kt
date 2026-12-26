package com.saffawwal.widget

import android.appwidget.AppWidgetManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

class SaffWidgetModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SaffWidget")

    AsyncFunction("publish") { snapshot: String? ->
      Snapshot.save(context, snapshot)
      refreshWidgets(context)
    }

    AsyncFunction("canPin") {
      AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
    }

    AsyncFunction("pin") { kind: String ->
      check(AppWidgetManager.getInstance(context).requestPinAppWidget(Kind.valueOf(kind.uppercase(Locale.ROOT)).component(context), null, null)) {
        "The home screen did not take the request"
      }
    }
  }
}
