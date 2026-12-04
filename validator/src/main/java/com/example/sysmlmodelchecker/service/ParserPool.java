package com.example.sysmlmodelchecker.service;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 解析端地址池：登记当前可用的解析服务（Node）实例，转发时轮询取一个。
 *
 * <p>为什么需要池——解析端 {@code parseSysmlXml} 是同步 CPU 活儿，Node 单进程
 * 事件循环里一次只能解析一个模型。要「多个解析任务同时进行」就必须跑多份解析端
 * 进程（各自端口），Java 侧按池轮询分发。解析端源码不改，只多起几个实例。
 */
@Component
public class ParserPool {

    private final List<String> baseUrls = new CopyOnWriteArrayList<>();
    private final AtomicInteger cursor = new AtomicInteger();

    /** 整体替换（启动时登记本批拉起的实例） */
    public void replaceAll(List<String> urls) {
        baseUrls.clear();
        if (urls != null) {
            baseUrls.addAll(urls);
        }
        cursor.set(0);
    }

    /** 追加一个实例（外部手工起的解析端也走这里登记） */
    public void add(String baseUrl) {
        if (baseUrl != null && !baseUrls.contains(baseUrl)) {
            baseUrls.add(baseUrl);
        }
    }

    public List<String> urls() {
        return List.copyOf(baseUrls);
    }

    public boolean isEmpty() {
        return baseUrls.isEmpty();
    }

    /**
     * 轮询取一个实例地址。池空时抛异常，由调用方转成「解析服务未就绪」提示。
     */
    public String next() {
        if (baseUrls.isEmpty()) {
            throw new IllegalStateException("NO_PARSER");
        }
        int i = Math.floorMod(cursor.getAndIncrement(), baseUrls.size());
        return baseUrls.get(i);
    }
}
