/* =========================================================
   API 封装：统一处理 Result{success,message,data} 包装
   ========================================================= */
const Api = (() => {

    async function request(url, options) {
        let res;
        try {
            res = await fetch(url, options);
        } catch (e) {
            // 端口跟着页面走：8081 上调试时提示「请确认 8080 已启动」会把人带偏
            throw new Error("网络请求失败，请确认后端已启动（" + location.origin + "）");
        }
        let body = null;
        const text = await res.text();
        if (text) {
            try { body = JSON.parse(text); } catch (e) { body = { success: false, message: text }; }
        }
        if (!res.ok) {
            throw new Error((body && body.message) || "HTTP " + res.status);
        }
        return body;
    }

    return {
        /** GET */
        get(url) {
            return request(url);
        },
        /** POST JSON */
        async postJson(url, data) {
            const result = await request(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data)
            });
            if (url === "/api/tasks" && result && result.success !== false && result.data && result.data.id != null) {
                window.SysMLWorkspace?.notifyTasksChanged();
            }
            return result;
        },
        /** PUT JSON */
        putJson(url, data) {
            return request(url, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data)
            });
        },
        /** DELETE */
        del(url) {
            return request(url, { method: "DELETE" });
        },
        /** multipart 文件上传 */
        upload(url, file) {
            const fd = new FormData();
            fd.append("file", file);
            return request(url, { method: "POST", body: fd });
        },
        /**
         * multipart 文件上传（带真实字节进度）。
         * fetch 拿不到上传进度，这里走 XHR；onProgress(loaded, total) 在发送期间被多次调用。
         * 返回 Promise，另挂 abort() 供「取消任务」掐掉在途上传（被中止时 reject）。
         */
        uploadWithProgress(url, file, onProgress) {
            const xhr = new XMLHttpRequest();
            const fd = new FormData();
            fd.append("file", file);
            const p = new Promise((resolve, reject) => {
                xhr.open("POST", url);
                xhr.upload.onprogress = e => {
                    if (onProgress && e.lengthComputable) onProgress(e.loaded, e.total);
                };
                xhr.onload = () => {
                    let body = null;
                    const text = xhr.responseText;
                    if (text) {
                        try { body = JSON.parse(text); } catch (e) { body = { success: false, message: text }; }
                    }
                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve(body);
                    } else {
                        reject(new Error((body && body.message) || ("HTTP " + xhr.status)));
                    }
                };
                xhr.onabort = () => reject(new Error("已取消"));
                xhr.onerror = () => reject(new Error("网络请求失败，请确认后端已启动（" + location.origin + "）"));
                xhr.send(fd);
            });
            p.abort = () => { try { xhr.abort(); } catch (e) { /* 已结束则忽略 */ } };
            return p;
        }
    };
})();