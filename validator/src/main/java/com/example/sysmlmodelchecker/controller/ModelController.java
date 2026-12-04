package com.example.sysmlmodelchecker.controller;


import com.example.sysmlmodelchecker.model.ModelInfo;
import com.example.sysmlmodelchecker.model.Result;
import com.example.sysmlmodelchecker.service.ModelService;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;


import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;


@RestController
@RequestMapping("/api/models")
public class ModelController {



    @Autowired
    private ModelService modelService;

    /**
     * 存储根目录。单机交付包装在 Program Files 下时 user.dir 不可写，
     * 所以优先取配置项 app.storage-dir；没配则落到 %APPDATA%\SysMLModelChecker。
     */
    @Value("${app.storage-dir:}")
    private String storageDir;


    private Path resolveStorageDir() throws IOException {

        String appData = System.getenv("APPDATA");

        String base = (storageDir != null && !storageDir.isBlank())
                ? storageDir
                : (appData != null && !appData.isBlank())
                    ? appData + File.separator + "SysMLModelChecker"
                    : System.getProperty("user.dir") + File.separator + "data";

        Path p = Paths.get(base).toAbsolutePath().normalize();

        Files.createDirectories(p);

        return p;

    }



    /**
     * 测试接口
     */
    @GetMapping("/test")
    public String test(){

        return "MBSE模型检验工具运行正常";

    }




    /**
     * 上传SysML模型
     */
    @PostMapping("/upload")
    public Result upload(
            @RequestParam("file") MultipartFile file
    ){


        try {


            // 文件名
            String originalName =
                    file.getOriginalFilename();



            if(originalName==null || !isSupportedModelFile(originalName)){


                return Result.error(
                        "只支持 .xml / .mdxml / .xmi 模型文件与 .mdzip 工程包"
                );

            }



            // 创建保存目录（单机包走 resolveStorageDir，不写安装目录）

            Path dir = resolveStorageDir();


            // 防止重名

            String newFileName =
                    UUID.randomUUID()
                            +"_"+originalName;



            // 文件完整路径

            String filePath =
                    dir.resolve(newFileName)
                            .toString();



            // 保存文件

            File saveFile =
                    new File(filePath);


            file.transferTo(saveFile);





            // 模型编号

            String modelId =
                    UUID.randomUUID()
                            .toString();




            // 模型名称

            String modelName =
                    originalName.substring(
                            0,
                            originalName.lastIndexOf(".")
                    );




            String uploadTime =
                    LocalDateTime.now()
                            .format(
                                    DateTimeFormatter.ofPattern(
                                            "yyyy-MM-dd HH:mm:ss")
                            );





            ModelInfo info =
                    new ModelInfo(

                            modelId,

                            originalName,

                            modelName,

                            "未知",

                            uploadTime,

                            "已保存",

                            filePath

                    );




            modelService.saveModel(info);




            return Result.success(
                    info,
                    "文件上传成功"
            );



        }catch(Exception e){


            e.printStackTrace();


            return Result.error(
                    e.getMessage()
            );

        }

    }

    /**
     * 可导入的模型文件：单文件 XMI 变体（.xml / .mdxml / .xmi），
     * 以及 MagicDraw 工程包（.mdzip 本质是 zip，内部就是 XMI）。
     */
    static boolean isSupportedModelFile(String fileName) {

        String lower = fileName.toLowerCase();

        return lower.endsWith(".xml")
                || lower.endsWith(".mdxml")
                || lower.endsWith(".xmi")
                || lower.endsWith(".mdzip")
                || lower.endsWith(".zip");

    }




    /**
     * 查询模型列表
     */
    @GetMapping
    public Result<List<ModelInfo>> list(){


        return Result.success(
                modelService.findAll(),
                "查询成功"
        );

    }




    /**
     * 查询模型详情
     */
    @GetMapping("/{id}")
    public Result<ModelInfo> detail(
            @PathVariable String id
    ){


        ModelInfo modelInfo =
                modelService.findById(id);



        if(modelInfo == null){


            return Result.error(
                    "模型不存在"
            );

        }



        return Result.success(
                modelInfo,
                "查询成功"
        );


    }



}
