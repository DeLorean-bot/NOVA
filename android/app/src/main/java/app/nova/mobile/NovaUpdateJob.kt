package app.nova.mobile

import android.app.job.JobParameters
import android.app.job.JobService
import android.os.Handler
import android.os.Looper

class NovaUpdateJob : JobService() {
    @Volatile private var running: JobParameters? = null

    override fun onStartJob(params: JobParameters): Boolean {
        running = params
        AndroidUpdates.check(this, cancelled = { running !== params }) { retry ->
            Handler(Looper.getMainLooper()).post {
                if (running === params) {
                    running = null
                    jobFinished(params, retry)
                }
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        if (running === params) running = null
        return true
    }
}
